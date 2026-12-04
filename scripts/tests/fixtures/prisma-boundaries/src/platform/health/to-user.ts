// Violation: platform code knows no business model (B4); B6 reports the model use as well.
declare const prisma: any;

export const users = () => prisma.user.count();
