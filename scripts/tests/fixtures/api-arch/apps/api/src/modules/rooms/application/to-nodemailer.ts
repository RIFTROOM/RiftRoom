// VIOLATION api-mailer-only-in-platform-mail (B8) and api-application-npm-allowlist (L5).
import nodemailer from 'nodemailer';
export const mailer = nodemailer;
