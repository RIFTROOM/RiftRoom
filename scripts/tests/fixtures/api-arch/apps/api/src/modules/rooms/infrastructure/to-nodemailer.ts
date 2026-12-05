// VIOLATION api-mailer-only-in-platform-mail (B8): even an adapter goes through platform/mail, not nodemailer.
import nodemailer from 'nodemailer';
export const mailer = nodemailer;
