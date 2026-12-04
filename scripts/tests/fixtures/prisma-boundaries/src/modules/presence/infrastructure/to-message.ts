// Violation: presence has no schema file (Redis only), so any model — here chat.Message — is foreign.
declare const prisma: any;

export const recent = () => prisma.message.findFirst();
