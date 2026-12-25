/** One email the instance sends, to one person. */
export interface EmailMessage {
  subject: string;
  text: string;
  html: string;
}

/**
 * What came of handing an email to the mail server. `sent` means it took it, not that it has arrived.
 * Otherwise `problem` says why, in our words: a mail server's own can hold addresses.
 */
export type EmailResult = { sent: true } | { sent: false; problem: string };

export interface EmailSender {
  send(to: string, message: EmailMessage): Promise<EmailResult>;
}
