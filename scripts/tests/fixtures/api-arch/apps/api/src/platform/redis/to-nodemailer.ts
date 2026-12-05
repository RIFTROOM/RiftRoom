// VIOLATION api-mailer-only-in-platform-mail (B8): another platform part does not send mail itself.
import nodemailer from 'nodemailer';
export const mailer = nodemailer;
