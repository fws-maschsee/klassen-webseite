import type { Database } from 'better-sqlite3'
import { dbTimestampBefore, openDb } from './index.ts'

// Absenderadressen sind personenbezogen; länger als ein Quartal braucht niemand die Antwort auf „warum kam meine Mail nicht an?“.
const AUFBEWAHRUNG_SEKUNDEN = 90 * 24 * 60 * 60

export type ListRejectionInput = {
	list_address: string
	reason: string
	header_from: string | null
	envelope_from: string
	auth_result: string
	subject: string | null
	message_id: string | null
}

export type ListRejectionRow = ListRejectionInput & {
	id: number
	rejected_at: string
}

export const recordListRejection = (
	input: ListRejectionInput,
	db: Database = openDb(),
): void => {
	db.prepare<[string]>('DELETE FROM list_rejections WHERE rejected_at < ?').run(
		dbTimestampBefore(AUFBEWAHRUNG_SEKUNDEN),
	)
	db.prepare(
		`INSERT INTO list_rejections
       (list_address, reason, header_from, envelope_from, auth_result, subject, message_id)
     VALUES (@list_address, @reason, @header_from, @envelope_from, @auth_result, @subject, @message_id)`,
	).run(input)
}

export const recentListRejections = (
	limit = 50,
	db: Database = openDb(),
): ListRejectionRow[] =>
	db
		.prepare<[number], ListRejectionRow>(
			'SELECT * FROM list_rejections ORDER BY id DESC LIMIT ?',
		)
		.all(limit)
