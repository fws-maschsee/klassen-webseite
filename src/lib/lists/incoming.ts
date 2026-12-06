import type { Database } from 'better-sqlite3'
import type { ParsedMail } from 'mailparser'
import { simpleParser } from 'mailparser'
import { enqueueListMessage } from '../db/listQueue.ts'
import { recordListRejection } from '../db/listRejections.ts'
import {
	getMailingList,
	isSenderAllowed,
	normalizeEmail,
	resolveListRecipients,
} from '../db/mailingLists.ts'
import { einstellungFuer } from '../db/recipientSettings.ts'
import type { MailingListRow } from '../db/types.ts'
import type { AccountCheckReport } from '../versand/kontopruefung.ts'
import { pruefeKonten } from '../versand/kontopruefung.ts'
import { pruefeDkimFuerDomain, type ResolveTxt } from './dkim.ts'

export type IncomingResult =
	| {
			kind: 'enqueued'
			message_id: number
			recipients: number
			duplicate: boolean
			account_check?: AccountCheckReport
	  }
	| { kind: 'skipped'; reason: string; account_check?: AccountCheckReport }
	| { kind: 'unknown_list'; reason: string }
	| { kind: 'rejected'; reason: string }
	| { kind: 'unavailable'; reason: string }

export const statusForResult = (result: IncomingResult): number => {
	switch (result.kind) {
		case 'enqueued':
			return 202
		case 'skipped':
			return 200
		case 'unknown_list':
			return 404
		case 'rejected':
			return 403
		case 'unavailable':
			return 503
	}
}

const headerString = (
	headers: Map<string, unknown>,
	key: string,
): string | undefined => {
	const v = headers.get(key)
	if (typeof v === 'string') return v.toLowerCase()
	if (v && typeof v === 'object' && 'value' in v) {
		const val = (v as { value: unknown }).value
		if (typeof val === 'string') return val.toLowerCase()
	}
	return undefined
}

export type SenderCheck =
	| { allowed: true; list: string; label: string; recipients: number }
	| { allowed: false; reason: string; list?: string }

export const checkListSender = (
	listAddress: string,
	fromEmail: string,
	db?: Database,
): SenderCheck => {
	const list = getMailingList(listAddress, db)
	if (!list)
		return { allowed: false, reason: `Unbekannte Liste "${listAddress}".` }
	if (list.aktiv !== 1) {
		return {
			allowed: false,
			reason: `Die Liste "${listAddress}" ist derzeit deaktiviert.`,
			list: list.address,
		}
	}
	if (!isSenderAllowed(list, fromEmail, db)) {
		return {
			allowed: false,
			reason: `Diese Absenderadresse ist nicht berechtigt, an die Liste "${listAddress}" zu schreiben.`,
			list: list.address,
		}
	}
	return {
		allowed: true,
		list: list.address,
		label: list.label,
		recipients: resolveListRecipients(list, db).length,
	}
}

export type IncomingParams = {
	listName: string
	envelopeFrom: string
	messageId?: string | null
	resolveTxt?: ResolveTxt
}

type ErmittelterAbsender =
	| { kind: 'ok'; email: string; beleg: string }
	| { kind: 'abgewiesen'; grund: string; beleg: string }
	| { kind: 'temperror'; grund: string; beleg: string }

// Zuerst der per DKIM bestätigte From: Bei SES u. Ä. ist der Envelope eine VERP-Bounce-Adresse, die sonst als Absender
// verteilt würde (offene Listen) oder gar nicht berechtigt ist. Ohne gültige DKIM-Signatur seiner Domain zählt der From
// nie, sonst wäre er frei fälschbar; dann gilt wie bisher der Envelope.
const ermittleAbsender = async (
	list: MailingListRow,
	envelopeFrom: string,
	rawBody: Buffer,
	fromAdressen: string[],
	db: Database | undefined,
	resolveTxt: ResolveTxt | undefined,
): Promise<ErmittelterAbsender> => {
	const envelope = normalizeEmail(envelopeFrom)
	const envelopeBerechtigt = isSenderAllowed(list, envelope, db)
	const kandidat =
		fromAdressen.length === 1 ? normalizeEmail(fromAdressen[0] ?? '') : ''

	if (kandidat === envelope && envelopeBerechtigt)
		return { kind: 'ok', email: envelope, beleg: 'From = Envelope' }
	if (kandidat === '' || !isSenderAllowed(list, kandidat, db)) {
		return envelopeBerechtigt
			? { kind: 'ok', email: envelope, beleg: 'Envelope berechtigt' }
			: {
					kind: 'abgewiesen',
					grund: 'weder Envelope noch From berechtigt',
					beleg:
						kandidat === '' ? 'kein eindeutiger From' : 'From nicht berechtigt',
				}
	}

	const dkim = await pruefeDkimFuerDomain(
		rawBody,
		kandidat.slice(kandidat.lastIndexOf('@') + 1),
		{ resolveTxt },
	)
	if (dkim.kind === 'pass')
		return { kind: 'ok', email: kandidat, beleg: `DKIM pass (${dkim.domain})` }
	const beleg = `DKIM ${dkim.kind}: ${dkim.reason}`
	if (envelopeBerechtigt)
		return {
			kind: 'ok',
			email: envelope,
			beleg: `Envelope berechtigt; ${beleg}`,
		}
	return dkim.kind === 'temperror'
		? { kind: 'temperror', grund: dkim.reason, beleg }
		: {
				kind: 'abgewiesen',
				grund: `From berechtigt, aber nicht per DKIM bestätigt: ${dkim.reason}`,
				beleg,
			}
}

const protokolliereAblehnung = (
	listAddress: string,
	reason: string,
	beleg: string,
	envelopeFrom: string,
	parsed: ParsedMail,
	params: IncomingParams,
	db?: Database,
): void => {
	const eintrag = {
		list_address: listAddress,
		reason,
		header_from: parsed.from?.value?.[0]?.address
			? normalizeEmail(parsed.from.value[0].address)
			: null,
		envelope_from: normalizeEmail(envelopeFrom),
		auth_result: beleg,
		subject: parsed.subject ?? null,
		message_id: params.messageId ?? parsed.messageId ?? null,
	}
	console.warn(`[lists/incoming] abgelehnt ${JSON.stringify(eintrag)}`)
	// Das Protokoll darf die Ablehnung nicht in einen 500 verwandeln, sonst stellt der Worker endlos neu zu.
	try {
		recordListRejection(eintrag, db)
	} catch (fehler) {
		console.error('[lists/incoming] Ablehnung nicht gespeichert', fehler)
	}
}

export const handleIncomingListMail = async (
	rawBody: Buffer,
	params: IncomingParams,
	db?: Database,
): Promise<IncomingResult> => {
	const { listName, envelopeFrom } = params

	const list = getMailingList(listName, db)
	if (!list) {
		console.warn(
			`[lists/incoming] abgelehnt: unbekannte Liste ${JSON.stringify(listName)}`,
		)
		return {
			kind: 'unknown_list',
			reason: `Es gibt keine Liste "${listName}".`,
		}
	}

	const parsed = await simpleParser(rawBody)
	const ablehnen = (reason: string, beleg: string): IncomingResult => {
		protokolliereAblehnung(
			list.address,
			reason,
			beleg,
			envelopeFrom,
			parsed,
			params,
			db,
		)
		return { kind: 'rejected', reason }
	}

	if (list.aktiv !== 1) {
		return ablehnen(`Die Liste "${listName}" ist derzeit deaktiviert.`, '-')
	}
	// Leerer Envelope heißt Bounce (RFC 5321 §4.5.5) — der gehört nie in einen Verteiler, egal was im From steht.
	if (!envelopeFrom.trim()) {
		return ablehnen('Die Nachricht hat keinen Absender.', 'leerer Envelope')
	}

	const ermittelt = await ermittleAbsender(
		list,
		envelopeFrom,
		rawBody,
		(parsed.from?.value ?? []).map((a) => a.address ?? ''),
		db,
		params.resolveTxt,
	)
	if (ermittelt.kind === 'temperror') {
		console.warn('[lists/incoming] Absenderprüfung vorübergehend gescheitert', {
			list: list.address,
			envelopeFrom: normalizeEmail(envelopeFrom),
			grund: ermittelt.grund,
		})
		return {
			kind: 'unavailable',
			reason: `Die Absenderprüfung ist gerade nicht möglich (${ermittelt.grund}). Die Nachricht wurde NICHT verteilt.`,
		}
	}
	if (ermittelt.kind === 'abgewiesen') {
		return ablehnen(
			`Diese Absenderadresse ist nicht berechtigt, an die Liste "${listName}" zu schreiben.`,
			`${ermittelt.grund}; ${ermittelt.beleg}`,
		)
	}
	const absender = ermittelt.email

	// mailparser buendelt alle List-*-Header unter dem strukturierten Header `list`.
	const listHeader = parsed.headers.get('list') as { id?: unknown } | undefined
	if (listHeader?.id) {
		return {
			kind: 'skipped',
			reason: 'Ist bereits eine Listenmail (List-Id gesetzt).',
		}
	}
	const autoSubmitted = headerString(parsed.headers, 'auto-submitted')
	if (autoSubmitted && autoSubmitted !== 'no') {
		return {
			kind: 'skipped',
			reason: `Automatische Antwort: ${autoSubmitted}.`,
		}
	}
	const precedence = headerString(parsed.headers, 'precedence')
	if (precedence === 'list' || precedence === 'bulk' || precedence === 'junk') {
		return {
			kind: 'skipped',
			reason: `Massenmail (Precedence: ${precedence}).`,
		}
	}

	const ohneAbsender =
		einstellungFuer(list.address, absender, db).ownMail !== 'copy'

	const aufgeloest = resolveListRecipients(list, db)
		.filter((r) => !(ohneAbsender && normalizeEmail(r.email) === absender))
		.map((r) => ({
			email: r.email,
			mitglied_id: r.mitglied_id,
		}))
	if (aufgeloest.length === 0) {
		return {
			kind: 'skipped',
			reason: 'Die Liste hat derzeit keine Empfänger.',
		}
	}

	// Nur in `enforce` kann das werfen; 503 lässt den Worker später erneut zustellen statt den Absender abzuweisen.
	let kontoPruefung: Awaited<
		ReturnType<typeof pruefeKonten<(typeof aufgeloest)[0]>>
	>
	try {
		kontoPruefung = await pruefeKonten(
			aufgeloest,
			(r) => ({ email: r.email, from_address_book: r.mitglied_id !== null }),
			{ db, occasion: `Liste ${list.address}` },
		)
	} catch (fehler) {
		return {
			kind: 'unavailable',
			reason: `Die Berechtigungsprüfung ist gerade nicht erreichbar (${
				fehler instanceof Error ? fehler.message : String(fehler)
			}). Die Nachricht wurde NICHT verteilt.`,
		}
	}

	const recipients = kontoPruefung.recipients
	// Eigener Fall: `enqueued` mit 0 Empfängern sähe im Dispatcher-Protokoll wie zugestellt aus.
	if (recipients.length === 0) {
		return {
			kind: 'skipped',
			reason:
				'Kein Empfänger dieser Liste hat noch ein Konto mit Rolle in dieser Klasse — die Nachricht wurde nicht verteilt.',
			account_check: kontoPruefung.report,
		}
	}

	const headerFrom = parsed.from?.value?.[0]
	const fromName = headerFrom?.name?.trim() || null
	const html = typeof parsed.html === 'string' ? parsed.html : null
	const text = typeof parsed.text === 'string' ? parsed.text : null
	const messageId = params.messageId ?? parsed.messageId ?? null

	const { message_id, enqueued, duplicate } = enqueueListMessage(
		{
			list_address: list.address,
			from_email: absender,
			from_name: fromName,
			subject: parsed.subject ?? '',
			body_html: html,
			body_text: text,
			original_message_id: messageId,
			// Ohne Message-ID keine Idempotenz – lieber doppelt verteilen als schlucken.
			idempotency_key: messageId ? `${list.address}|${messageId}` : null,
			attachments: parsed.attachments.map((a) => ({
				filename: a.filename ?? null,
				content_type: a.contentType ?? null,
				content: a.content,
			})),
			recipients,
		},
		db,
	)

	return {
		kind: 'enqueued',
		message_id,
		recipients: enqueued,
		duplicate,
		account_check: kontoPruefung.report,
	}
}
