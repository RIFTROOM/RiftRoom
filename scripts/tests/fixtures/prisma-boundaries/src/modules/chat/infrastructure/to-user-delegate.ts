// Violation: chat calls the delegate of users.User.
declare const prisma: any;

export const authors = () => prisma.client.user.findMany();
