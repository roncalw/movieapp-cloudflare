import { connect } from 'cloudflare:sockets';
import { afterEach, expect, it, vi } from 'vitest';
import { sendSmtpEmail } from '../src/notifications/smtpClient';
vi.mock('cloudflare:sockets', () => ({ connect: vi.fn() }));

const config = { host: 'example.test', port: 465, username: 'test', password: 'test' };
const email = { from: 'from@example.test', to: 'to@example.test', subject: 'result', text: 'report' };
afterEach(() => vi.useRealTimers());

function createSocket(replies: number[]) {
	const close = vi.fn(async () => {});
	const readable = new ReadableStream({
		start(controller) {
			for (const code of replies) controller.enqueue(new TextEncoder().encode(code + ' ok\r\n'));
			if (replies.length) controller.close();
		},
	});
	vi.mocked(connect).mockReturnValue({ readable, writable: new WritableStream(), close } as unknown as Socket);
	return { readable, close };
}

it('preserves delivery acceptance when the server disconnects before QUIT', async () => {
	const socket = createSocket([220, 250, 334, 334, 235, 250, 250, 354, 250]);
	expect(await sendSmtpEmail(config, email)).toMatchObject({ smtpAcceptedReply: '250 ok' });
	expect(socket.close).toHaveBeenCalledOnce();
});
it('reports the original timeout and releases a pending read', async () => {
	vi.useFakeTimers();
	const socket = createSocket([]);
	const result = expect(sendSmtpEmail(config, email)).rejects.toThrow('SMTP read timed out');
	await vi.advanceTimersByTimeAsync(30000);
	await result;
	expect(socket.readable.locked).toBe(false);
	expect(socket.close).toHaveBeenCalledOnce();
});
