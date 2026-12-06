import { readFileSync } from 'node:fs'
import type { Database } from 'better-sqlite3'
import { beforeEach, describe, expect, test } from 'vitest'
import { upsertGroup } from '../../src/lib/db/groups.ts'
import { upsertMailingList } from '../../src/lib/db/mailingLists.ts'
import { upsertMitglied } from '../../src/lib/db/members.ts'
import type { SendInput } from '../../src/lib/email/transport.ts'
import type { ResolveTxt } from '../../src/lib/lists/dkim.ts'
import {
	checkListSender,
	handleIncomingListMail,
	statusForResult,
} from '../../src/lib/lists/incoming.ts'
import { processListBatch } from '../../src/lib/lists/queue.ts'
import { createTestDb } from '../helpers/db.ts'

const dkimFixture = (name: string): Buffer =>
	readFileSync(new URL(`../fixtures/dkim/${name}`, import.meta.url))

const fixtureDnsEintraege: Record<string, string> = JSON.parse(
	dkimFixture('dns.json').toString('utf-8'),
)

const fixtureDns: ResolveTxt = async (name) => {
	const eintrag = fixtureDnsEintraege[name]
	if (!eintrag) throw Object.assign(new Error(name), { code: 'ENOTFOUND' })
	return [[eintrag]]
}

let db: Database
let sent: SendInput[]

const transport = {
	send: async (input: SendInput) => {
		sent.push(input)
		return { messageId: `<out-${sent.length}@example.org>` }
	},
}

const rawMail = (headers: Record<string, string>, body = 'Inhalt'): Buffer => {
	const head = Object.entries(headers)
		.map(([k, v]) => `${k}: ${v}`)
		.join('\r\n')
	return Buffer.from(`${head}\r\n\r\n${body}`, 'utf-8')
}

type DeliverOptions = {
	envelopeFrom?: string
	headerFrom?: string
	messageId?: string
	subject?: string
	listName?: string
	extraHeaders?: Record<string, string>
}

const deliver = async (options: DeliverOptions = {}) => {
	const envelopeFrom = options.envelopeFrom ?? 'vera@example.org'
	const headers: Record<string, string> = {
		Subject: options.subject ?? 'Betreff',
		From: options.headerFrom ?? envelopeFrom,
		...(options.messageId ? { 'Message-ID': options.messageId } : {}),
		...options.extraHeaders,
	}
	const result = await handleIncomingListMail(
		rawMail(headers),
		{
			listName: options.listName ?? 'eltern',
			envelopeFrom,
			messageId: options.messageId ?? null,
		},
		db,
	)
	for (;;) {
		const batch = await processListBatch({ db, transport })
		if (batch.kind !== 'batch_done') break
	}
	return result
}

beforeEach(() => {
	db = createTestDb()
	sent = []
	upsertGroup({ key: 'elternvertretung', label: 'Elternvertretung' }, db)
	upsertMitglied(
		{
			id: 'vertreterin',
			first_name: 'Vera',
			last_name: 'Beispiel',
			email: 'vera@example.org',
			groups: ['eltern', 'elternvertretung'],
		},
		db,
	)
	upsertMitglied(
		{
			id: 'anna',
			first_name: 'Anna',
			last_name: 'Beispiel',
			email: 'anna@example.org',
			groups: ['eltern'],
		},
		db,
	)
	upsertMailingList(
		{
			address: 'eltern',
			label: 'Eltern',
			recipient_groups: ['eltern'],
			poster_groups: ['elternvertretung'],

			poster_policy: 'eingeschraenkt',
			subject_prefix: '[Eltern]',
			reply_mode: 'sender',
		},
		db,
	)
})

describe('Annahme und Verteilung', () => {
	test('verteilt an alle Empfaenger, mit Prefix und umgeschriebenem From', async () => {
		const result = await deliver({
			headerFrom: 'Vera Beispiel <vera@example.org>',
			subject: 'Termin',
			messageId: '<a1@example.org>',
		})

		expect(result.kind).toBe('enqueued')
		expect(statusForResult(result)).toBe(202)
		expect(sent).toHaveLength(2)
		expect(sent.map((m) => m.envelope?.to).sort()).toEqual([
			'anna@example.org',
			'vera@example.org',
		])
		expect(sent[0]?.subject).toBe('[Eltern] Termin')
		expect(sent[0]?.from).toContain(
			'Vera Beispiel (vera@example.org) via Eltern',
		)
		expect(sent[0]?.from).toContain('eltern@')
		expect(sent[0]?.headers?.['X-Original-From']).toContain('vera@example.org')
		expect(sent[0]?.headers?.Precedence).toBe('list')
		expect(sent[0]?.headers?.['List-Id']).toContain('eltern.')
	})

	test('der Opt-out-Fuss kommt bis in den Versand', async () => {
		await deliver({
			headerFrom: 'Vera Beispiel <vera@example.org>',
			subject: 'Termin',
			messageId: '<fuss@example.org>',
		})
		expect(sent[0]?.text).toContain(
			'Sie erhalten diese Nachricht, weil Ihre Adresse im Verteiler',
		)
		expect(sent[0]?.text).toContain('verwaltung@example.org')
	})

	test('To traegt die Liste, das Kuvert den Empfaenger', async () => {
		await deliver({ messageId: '<to@example.org>' })
		expect(sent[0]?.to).toContain('eltern@')
		expect(sent.map((m) => m.envelope?.to).sort()).toEqual([
			'anna@example.org',
			'vera@example.org',
		])
	})

	test('reply_mode sender laesst Antworten an den Absender gehen', async () => {
		await deliver({ messageId: '<a2@example.org>' })
		expect(sent[0]?.replyTo).toBe('vera@example.org')
	})

	test('reply_mode list laesst Antworten an die Liste gehen', async () => {
		upsertMailingList(
			{
				address: 'eltern',
				label: 'Eltern',
				recipient_groups: ['eltern'],
				poster_groups: ['elternvertretung'],

				poster_policy: 'eingeschraenkt',
				reply_mode: 'list',
			},
			db,
		)
		await deliver({ messageId: '<a3@example.org>' })
		expect(sent[0]?.replyTo).toContain('eltern@')
	})

	test('Prefix wird nicht doppelt gesetzt', async () => {
		await deliver({
			subject: '[Eltern] Re: Termin',
			messageId: '<a4@example.org>',
		})
		expect(sent[0]?.subject).toBe('[Eltern] Re: Termin')
	})
})

describe('Berechtigung', () => {
	test('autorisiert wird der Envelope-Absender, nicht der From-Header', async () => {
		const result = await deliver({
			envelopeFrom: 'fremd@example.org',
			headerFrom: 'Vera Beispiel <vera@example.org>',
			messageId: '<spoof@example.org>',
		})
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(sent).toHaveLength(0)
	})

	test('berechtigter Envelope-Absender kommt durch, auch bei abweichendem From', async () => {
		const result = await deliver({
			envelopeFrom: 'vera@example.org',
			headerFrom: 'Vera privat <vera-privat@example.org>',
			messageId: '<abweichend@example.org>',
		})
		expect(result.kind).toBe('enqueued')
		expect(sent).toHaveLength(2)
	})

	const SES_ENVELOPE = '0107abc-000000@eu-central-1.amazonses.com'

	const deliverSigned = async (
		raw: Buffer,
		resolveTxt: ResolveTxt = fixtureDns,
	) => {
		const result = await handleIncomingListMail(
			raw,
			{ listName: 'eltern', envelopeFrom: SES_ENVELOPE, resolveTxt },
			db,
		)
		for (;;) {
			const batch = await processListBatch({ db, transport })
			if (batch.kind !== 'batch_done') break
		}
		return result
	}

	test('DKIM-signierter From berechtigt bei fremdem Envelope (SES)', async () => {
		const result = await deliverSigned(dkimFixture('rsa-relaxed.eml'))
		expect(result.kind).toBe('enqueued')
		expect(sent.length).toBeGreaterThan(0)
		expect(sent.map((s) => s.to)).not.toContain('vera@example.org')
	})

	test('veränderte DKIM-signierte Mail berechtigt nicht', async () => {
		const raw = Buffer.from(
			dkimFixture('rsa-relaxed.eml')
				.toString('latin1')
				.replace('Donnerstag.', 'Freitag.'),
			'latin1',
		)
		const result = await deliverSigned(raw)
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(sent).toHaveLength(0)
	})

	test('From ohne DKIM berechtigt nicht', async () => {
		const result = await deliver({
			envelopeFrom: SES_ENVELOPE,
			headerFrom: 'Vera Beispiel <vera@example.org>',
			messageId: '<ohne-dkim@example.org>',
		})
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(sent).toHaveLength(0)
	})

	test('DNS-Störung bei der DKIM-Prüfung ergibt 503 statt Ablehnung', async () => {
		const result = await deliverSigned(dkimFixture('ed25519.eml'), async () => {
			throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })
		})
		expect(result).toMatchObject({ kind: 'unavailable' })
		expect(statusForResult(result)).toBe(503)
		expect(sent).toHaveLength(0)
	})

	test('unberechtigter Absender wird abgelehnt und nichts verschickt', async () => {
		const result = await deliver({
			envelopeFrom: 'anna@example.org',
			messageId: '<b1@example.org>',
		})
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(statusForResult(result)).toBe(403)
		expect(sent).toHaveLength(0)
	})

	test('unbekannte Liste ergibt 404, nicht 403', async () => {
		const result = await deliver({ listName: 'gibtsnicht' })
		expect(result).toMatchObject({ kind: 'unknown_list' })
		expect(statusForResult(result)).toBe(404)
	})

	test('deaktivierte Liste wird abgelehnt', async () => {
		upsertMailingList(
			{
				address: 'eltern',
				label: 'Eltern',
				recipient_groups: ['eltern'],
				poster_groups: ['elternvertretung'],

				poster_policy: 'eingeschraenkt',
				aktiv: false,
			},
			db,
		)
		const result = await deliver()
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(statusForResult(result)).toBe(403)
	})

	test('leerer Envelope-Absender wird abgelehnt', async () => {
		const result = await deliver({ envelopeFrom: '' })
		expect(result).toMatchObject({ kind: 'rejected' })
	})

	test('Ablehnungsgruende nennen keine Empfaengeradressen', async () => {
		const result = await deliver({ envelopeFrom: 'anna@example.org' })
		if (result.kind !== 'rejected') throw new Error('erwartet: rejected')
		expect(result.reason).not.toContain('vera@example.org')
		expect(result.reason).toContain('eltern')
	})
})

const rejections = () =>
	db
		.prepare<
			[],
			{
				list_address: string
				reason: string
				header_from: string | null
				envelope_from: string
				auth_result: string
				subject: string | null
			}
		>('SELECT * FROM list_rejections ORDER BY id')
		.all()

describe('Absender: DKIM-bestätigter From vor dem Envelope (SES und andere VERP-Absender)', () => {
	const SES_ENVELOPE =
		'010701a1e62385e0-ffd793df-d2a2-432a-9fd8-a8bde1665777-000000@eu-central-1.amazonses.com'

	const deliverRaw = async (
		raw: Buffer,
		envelopeFrom: string,
		resolveTxt: ResolveTxt = fixtureDns,
	) => {
		const result = await handleIncomingListMail(
			raw,
			{ listName: 'eltern', envelopeFrom, resolveTxt },
			db,
		)
		for (;;) {
			const batch = await processListBatch({ db, transport })
			if (batch.kind !== 'batch_done') break
		}
		return result
	}

	const listeOeffnen = () =>
		upsertMailingList(
			{
				address: 'eltern',
				label: 'Eltern',
				recipient_groups: ['eltern'],
				poster_policy: 'offen',
				subject_prefix: '[Eltern]',
				reply_mode: 'sender',
			},
			db,
		)

	test('offene Liste: SES-Mail wird im Namen des From verteilt, nicht der Bounce-Adresse', async () => {
		listeOeffnen()
		const result = await deliverRaw(
			dkimFixture('rsa-relaxed.eml'),
			SES_ENVELOPE,
		)
		expect(result.kind).toBe('enqueued')
		expect(sent.length).toBeGreaterThan(0)
		expect(sent[0]?.from).toContain('Vera Beispiel')
		expect(
			sent.map((m) => `${m.from} ${m.replyTo ?? ''}`).join(),
		).not.toContain('amazonses')
		// Der bestätigte Absender ist auch der, dessen Opt-out der eigenen Kopie greift.
		expect(sent.map((s) => s.to)).not.toContain('vera@example.org')
	})

	test('offene Liste ohne gültige DKIM-Signatur: wie früher der Envelope', async () => {
		listeOeffnen()
		const result = await deliver({
			envelopeFrom: SES_ENVELOPE,
			headerFrom: 'Vera Beispiel <vera@example.org>',
			messageId: '<ohne-dkim-offen@example.org>',
		})
		expect(result.kind).toBe('enqueued')
		expect(rejections()).toHaveLength(0)
	})

	test('offene Liste: DNS-Störung fällt auf den berechtigten Envelope zurück statt 503', async () => {
		listeOeffnen()
		const result = await deliverRaw(
			dkimFixture('ed25519.eml'),
			SES_ENVELOPE,
			async () => {
				throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })
			},
		)
		expect(result.kind).toBe('enqueued')
	})

	test('gefälschter From wird abgelehnt und mit DKIM-Ergebnis protokolliert', async () => {
		const result = await deliver({
			envelopeFrom: 'bounce-123@mailer.example.net',
			headerFrom: 'Vera Beispiel <vera@example.org>',
			subject: 'Gefälscht',
			messageId: '<forged-1@example.net>',
		})
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(sent).toHaveLength(0)
		expect(rejections()).toEqual([
			expect.objectContaining({
				list_address: 'eltern',
				reason: expect.stringContaining('nicht berechtigt'),
				header_from: 'vera@example.org',
				envelope_from: 'bounce-123@mailer.example.net',
				auth_result: expect.stringContaining('DKIM fail: keine DKIM-Signatur'),
				subject: 'Gefälscht',
			}),
		])
	})

	test('weder From noch Envelope berechtigt: protokolliert ohne DKIM-Abfrage', async () => {
		let abfragen = 0
		const raw = rawMail({
			Subject: 'x',
			From: 'fremd@example.net',
			'Message-ID': '<fremd@example.net>',
		})
		const result = await deliverRaw(raw, 'fremd@example.net', async () => {
			abfragen++
			return []
		})
		expect(result).toMatchObject({ kind: 'rejected' })
		expect(abfragen).toBe(0)
		expect(rejections()[0]?.auth_result).toContain('From nicht berechtigt')
	})

	test('abgelehnte Mail an eine deaktivierte Liste wird ebenfalls protokolliert', async () => {
		upsertMailingList(
			{
				address: 'eltern',
				label: 'Eltern',
				recipient_groups: ['eltern'],
				poster_groups: ['elternvertretung'],
				poster_policy: 'eingeschraenkt',
				aktiv: false,
			},
			db,
		)
		await deliver({ messageId: '<aus@example.org>' })
		expect(rejections()[0]?.reason).toContain('deaktiviert')
	})
})

describe('Schleifenschutz (angenommen, aber nicht verteilt)', () => {
	test('bereits gelistete Mail wird nicht erneut verteilt', async () => {
		const result = await deliver({
			extraHeaders: {
				'List-Id': 'Eltern <eltern.klasse-beispiel.example.org>',
			},
		})
		expect(result).toMatchObject({ kind: 'skipped' })
		expect(statusForResult(result)).toBe(200)
		expect(sent).toHaveLength(0)
	})

	test('Abwesenheitsnotiz wird nicht verteilt', async () => {
		const result = await deliver({
			extraHeaders: { 'Auto-Submitted': 'auto-replied' },
		})
		expect(result).toMatchObject({ kind: 'skipped' })
		expect(sent).toHaveLength(0)
	})

	test('Massenmail-Precedence wird nicht verteilt', async () => {
		const result = await deliver({ extraHeaders: { Precedence: 'bulk' } })
		expect(result).toMatchObject({ kind: 'skipped' })
	})
})

describe('Idempotenz des Eingangs', () => {
	test('zweite Zustellung derselben Mail verteilt nicht erneut', async () => {
		const first = await deliver({ messageId: '<einmalig@example.org>' })
		const second = await deliver({ messageId: '<einmalig@example.org>' })

		expect(first).toMatchObject({ kind: 'enqueued', duplicate: false })
		expect(second).toMatchObject({
			kind: 'enqueued',
			duplicate: true,
			recipients: 0,
		})
		expect(sent).toHaveLength(2)
	})

	test('ohne Message-ID gibt es keine Idempotenz-Garantie', async () => {
		await deliver()
		await deliver()
		expect(sent).toHaveLength(4)
	})

	test('dieselbe Message-ID auf einer anderen Liste ist keine Wiederholung', async () => {
		upsertMailingList(
			{
				address: 'info',
				label: 'Info',
				recipient_groups: ['eltern'],
				poster_groups: ['elternvertretung'],

				poster_policy: 'eingeschraenkt',
			},
			db,
		)
		await deliver({ messageId: '<gleich@example.org>' })
		const second = await deliver({
			messageId: '<gleich@example.org>',
			listName: 'info',
		})
		expect(second).toMatchObject({ kind: 'enqueued', duplicate: false })
		expect(sent).toHaveLength(4)
	})
})

describe('checkListSender (optionale Vorabpruefung)', () => {
	test('erlaubt berechtigte Absender und nennt die Empfaengerzahl', () => {
		expect(checkListSender('eltern', 'VERA@example.org', db)).toMatchObject({
			allowed: true,
			list: 'eltern',
			recipients: 2,
		})
	})

	test('lehnt unberechtigte Absender ab', () => {
		expect(checkListSender('eltern', 'anna@example.org', db)).toMatchObject({
			allowed: false,
		})
	})

	test('lehnt unbekannte Listen ab', () => {
		expect(checkListSender('gibtsnicht', 'vera@example.org', db)).toMatchObject(
			{
				allowed: false,
			},
		)
	})
})
