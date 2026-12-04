// Violation: chat reaches users.UserProfile through an element access.
declare const tx: any;

export const profiles = () => tx['userProfile'].count();
