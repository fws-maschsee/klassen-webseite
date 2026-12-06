import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
	listMessageStatus,
	recentListMessages,
	requeueListErrors,
} from '../../../lib/db/listQueue.ts'
import { recentListRejections } from '../../../lib/db/listRejections.ts'
import type { McpAuth } from '../guard.ts'
import { registerPersonalDataTool, registerWriteTool } from '../guard.ts'

const toJson = (value: unknown): string => JSON.stringify(value, null, 2)

export const registerListQueueTools = (
	server: McpServer,
	auth: McpAuth,
): void => {
	registerPersonalDataTool(
		server,
		auth,
		'list_list_messages',
		{
			title: 'Angenommene Listenmails auflisten',
			description:
				'Die zuletzt an einen Verteiler eingegangenen Mails, neueste zuerst, je Mail die Zahl der Zustellungen nach Status (queued/sending/sent/error). Das ist die Antwort auf "ist meine Mail an den Verteiler ueberhaupt angekommen?": Taucht sie hier nicht auf, hat die App sie nie angenommen (dann in die Logs des Cloudflare-Workers schauen). Steht sie mit error da, ist der Versand danach gescheitert — retry_failed_list_sends reicht ihn nach.',
			inputSchema: { limit: z.number().int().min(1).max(200).optional() },
		},
		({ limit }) => ({
			content: [
				{ type: 'text', text: toJson({ messages: recentListMessages(limit) }) },
			],
		}),
	)

	registerPersonalDataTool(
		server,
		auth,
		'get_list_message',
		{
			title: 'Zustand einer Listenmail anzeigen',
			description:
				'Eine angenommene Listenmail mit jeder einzelnen Zustellung: Empfaenger, Status, Fehlermeldung. Die id steht in list_list_messages.',
			inputSchema: { id: z.number().int().positive() },
		},
		({ id }) => {
			const status = listMessageStatus(id)
			if (!status) {
				return {
					isError: true as const,
					content: [
						{
							type: 'text' as const,
							text: `Keine angenommene Listenmail mit der id ${id}. list_list_messages zeigt vorhandene.`,
						},
					],
				}
			}
			return { content: [{ type: 'text', text: toJson(status) }] }
		},
	)

	registerPersonalDataTool(
		server,
		auth,
		'list_rejected_list_mails',
		{
			title: 'Abgelehnte Listenmails auflisten',
			description:
				'Mails, die ein Verteiler abgewiesen hat (der Absender bekam einen Bounce), neueste zuerst, hoechstens 90 Tage zurueck: Liste, Grund, From-Header, Envelope-Absender, Ergebnis der Absenderpruefung (eigene DKIM-Pruefung des From), Betreff. Das ist die Antwort auf "warum kam meine Mail nicht an?", wenn sie in list_list_messages fehlt. Berechtigt wird der From-Header, wenn eine gueltige DKIM-Signatur genau seiner Domain ihn bestaetigt, sonst der Envelope-Absender.',
			inputSchema: { limit: z.number().int().min(1).max(200).optional() },
		},
		({ limit }) => ({
			content: [
				{
					type: 'text',
					text: toJson({ rejections: recentListRejections(limit) }),
				},
			],
		}),
	)

	registerWriteTool(
		server,
		auth,
		'retry_failed_list_sends',
		{
			title: 'Gescheiterte Zustellungen einer Listenmail wiederholen',
			description:
				'Reiht genau die Empfaenger erneut ein, deren Zustellung mit error endete (error -> queued). Erfolgreich Belieferte werden nicht angefasst. Ohne id gilt es fuer ALLE Listenmails — der Fall nach einem Neustart, der einen ganzen Schwung Zustellungen unterbrochen hat. ACHTUNG: error heisst "unser Sendeversuch ist gescheitert", nicht sicher "SES hat nichts angenommen"; brach die Verbindung nach der Annahme ab, entsteht eine zweite Mail beim Empfaenger.',
			inputSchema: { id: z.number().int().positive().optional() },
		},
		({ id }) => ({
			content: [
				{
					type: 'text',
					text: toJson({ id: id ?? null, requeued: requeueListErrors(id) }),
				},
			],
		}),
	)
}
