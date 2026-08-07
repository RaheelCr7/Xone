export const NOTIFICATION_EVENTS = [
  {
    key: "SCORE_SUBMITTED",
    label: "Score pending approval",
    description: "Sent to an approver when a score is submitted or advances to their step.",
  },
  {
    key: "SCORE_APPROVED",
    label: "Score approved",
    description: "Sent to the scored person once their weekly score is fully approved.",
  },
  {
    key: "SCORE_REJECTED",
    label: "Score sent back for changes",
    description: "Sent to the scorer when an approver requests changes.",
  },
  {
    key: "PASSWORD_RESET",
    label: "Password reset by admin",
    description: "Sent to a user when an admin resets their password.",
  },
  {
    key: "PROFILE_UPDATED",
    label: "Profile updated by admin",
    description: "Sent to a user when an admin edits their contact details.",
  },
  {
    key: "USER_CREATED",
    label: "New user welcome email",
    description: "Sent to a new user when their account is created.",
  },
  {
    key: "CONCERN_RAISED",
    label: "Concern raised about a score",
    description: "Sent to a line manager and top-of-hierarchy when someone raises a concern.",
  },
  {
    key: "CONCERN_RESOLVED",
    label: "Concern resolved",
    description: "Sent to the person who raised a concern once it's resolved.",
  },
  {
    key: "REMINDER_UNSCORED_TEAM",
    label: "Reminder: unscored team members",
    description: "Sent to a manager who still has direct reports unscored for the current week.",
  },
  {
    key: "REMINDER_STALE_APPROVAL",
    label: "Reminder: approval sitting too long",
    description: "Sent to an approver when a score has been pending their decision for several days.",
  },
  {
    key: "REMINDER_STALE_CONCERN",
    label: "Reminder: concern sitting too long",
    description: "Sent again to a manager/top-of-hierarchy when an open concern hasn't been resolved in a while.",
  },
] as const;

export type NotificationEventKey = (typeof NOTIFICATION_EVENTS)[number]["key"];
