import * as net from 'net';
import * as tls from 'tls';

export type SmtpConfig = { host: string; port: number; secure: boolean; user?: string; pass?: string; timeoutMs?: number; rejectUnauthorized?: boolean };

/**
 * A small SMTP client: enough to hand one message to any provider (Resend, Postmark, Amazon SES, a GoDaddy mailbox...).
 * Port 465 is encrypted from the start; other ports are upgraded with STARTTLS when the server offers it.
 */
export async function sendSmtp(cfg: SmtpConfig, from: string, to: string, message: string): Promise<void> {
  const timeout = cfg.timeoutMs ?? 20_000;
  let socket: net.Socket | tls.TLSSocket = cfg.secure
    ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false })
    : net.connect({ host: cfg.host, port: cfg.port });
  socket.setTimeout(timeout);

  let buf = '';
  let waiting: ((r: { code: number; text: string }) => void) | null = null;
  let fail: ((e: Error) => void) | null = null;
  const lines: string[] = [];
  const flush = () => {
    // A reply is finished at the first line shaped "250 text" (a space after the code), earlier ones are "250-text".
    const done = lines.findIndex((l) => /^\d{3} /.test(l) || /^\d{3}$/.test(l));
    if (done >= 0 && waiting) {
      const block = lines.splice(0, done + 1);
      const w = waiting; waiting = null;
      w({ code: Number(block[block.length - 1].slice(0, 3)), text: block.join('\n') });
    }
  };
  const attach = (s: net.Socket) => {
    s.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) { lines.push(buf.slice(0, i)); buf = buf.slice(i + 2); }
      flush();
    });
    s.on('timeout', () => fail?.(new Error('The mail server did not answer in time')));
    s.on('error', (e) => fail?.(e));
    s.on('close', () => fail?.(new Error('The mail server closed the connection')));
  };
  attach(socket);

  const read = (): Promise<{ code: number; text: string }> => new Promise((resolve, reject) => { waiting = resolve; fail = reject; flush(); });
  const expect = async (ok: number[], what: string) => {
    const r = await read();
    if (!ok.includes(r.code)) throw new Error(`${what}: ${r.text.replace(/\n/g, ' ').slice(0, 200)}`);
    return r;
  };
  const say = (line: string) => socket.write(`${line}\r\n`);

  try {
    await expect([220], 'The mail server did not greet us');
    say('EHLO 24dokan'); let hello = await expect([250], 'EHLO refused');
    if (!cfg.secure && /STARTTLS/i.test(hello.text)) {
      say('STARTTLS'); await expect([220], 'STARTTLS refused');
      const plain = socket;
      plain.removeAllListeners('data'); plain.removeAllListeners('close'); plain.removeAllListeners('timeout');
      socket = tls.connect({ socket: plain, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false });
      socket.setTimeout(timeout);
      lines.length = 0; buf = '';
      attach(socket);
      await new Promise<void>((resolve, reject) => { fail = reject; (socket as tls.TLSSocket).once('secureConnect', () => resolve()); });
      say('EHLO 24dokan'); hello = await expect([250], 'EHLO refused');
    }
    if (cfg.user) {
      if (!cfg.secure && !(socket instanceof tls.TLSSocket)) throw new Error('This mail server does not offer an encrypted connection, so the password will not be sent');
      say(`AUTH PLAIN ${Buffer.from(`\0${cfg.user}\0${cfg.pass ?? ''}`).toString('base64')}`);
      await expect([235], 'The mail server refused the user name or password');
    }
    say(`MAIL FROM:<${from}>`); await expect([250], 'Sender refused');
    say(`RCPT TO:<${to}>`); await expect([250, 251], 'Recipient refused');
    say('DATA'); await expect([354], 'DATA refused');
    // Lines that start with a dot get another dot, and the message ends with a lone dot.
    socket.write(`${message.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')}\r\n.\r\n`);
    await expect([250], 'The message was refused');
    say('QUIT');
  } finally {
    fail = null;
    socket.destroy();
  }
}
