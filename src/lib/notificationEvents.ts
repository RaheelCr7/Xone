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
    label: "Request raised about a score",
    description: "Sent to a line manager and top-of-hierarchy when someone raises a request.",
  },
  {
    key: "CONCERN_RESOLVED",
    label: "Request resolved",
    description: "Sent to the person who raised a request once it's resolved.",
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
    label: "Reminder: request sitting too long",
    description: "Sent again to a manager/top-of-hierarchy when an open request hasn't been resolved in a while.",
  },
   {
      key: "ACCOUNT_SUSPENDED",
      label: "Account suspended or unsuspended",
      description: "Sent to a user when an admin suspends or lifts a suspension on their account.",
   },
   {
      key: "RESOURCE_ASSIGNED",
      label: "Resource assigned to project",
      description: "Sent to a user when they are assigned to a project.",
   },
   {
      key: "RESOURCE_MOVED",
      label: "Resource moved to another project",
      description: "Sent to a resource when they are scheduled to move to another project.",
   },
   {
      key: "RESOURCE_TEAM_LEAD_CHANGED",
      label: "Team Lead changed",
      description: "Sent to a resource and their new Team Lead when the responsible Team Lead changes.",
   },
   {
      key: "RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED",
      label: "Future assignment scheduled",
      description: "Sent to a resource when a future project assignment is scheduled for them.",
   },
   {
      key: "RESOURCE_RELEASE_SCHEDULED",
      label: "Release date set",
      description: "Sent to a resource when their release date is scheduled or changed.",
   },
   {
      key: "RESOURCE_RELEASE_CHANGED",
      label: "Release date updated",
      description: "Sent to a resource when their scheduled release date is changed.",
   },
   {
      key: "RESOURCE_RELEASED",
      label: "Resource released from project",
      description: "Sent to a resource when their assignment ends.",
   },
   {
      key: "RESOURCE_REQUEST_CREATED",
      label: "Resource request submitted",
      description: "Sent to resource managers when a new resource request is submitted.",
   },
   {
      key: "RESOURCE_REQUEST_UNDER_REVIEW",
      label: "Request under review",
      description: "Sent to the requesting TL when their request enters review.",
   },
   {
      key: "RESOURCE_REQUEST_PARTIALLY_FULFILLED",
      label: "Request partially filled",
      description: "Sent when some but all requested resources have been allocated.",
   },
   {
      key: "RESOURCE_REQUEST_FULFILLED",
      label: "Request fully filled",
      description: "Sent when all requested resources have been allocated.",
   },
   {
      key: "RESOURCE_REQUEST_REJECTED",
      label: "Request rejected",
      description: "Sent to the requesting TL when their request is rejected.",
   },
   {
      key: "RESOURCE_REQUEST_CANCELLED",
      label: "Request cancelled",
      description: "Sent to resource managers when a request is cancelled by the TL.",
   },
   {
      key: "RESOURCE_CANDIDATE_PROPOSED",
      label: "You have been proposed for a project",
      description: "Sent to a resource when they are proposed as a candidate.",
   },
   {
      key: "LEAVE_REQUESTED",
      label: "Leave request awaiting approval",
      description: "Sent to the approving manager when an employee submits a leave request.",
   },
   {
      key: "LEAVE_DECIDED",
      label: "Leave request decided",
      description: "Sent to the employee when their leave request is approved or rejected.",
   },
   {
      key: "LEAVE_CANCELLED",
      label: "Approved leave cancelled",
      description: "Sent to the approver when an employee cancels leave that was already approved.",
   },
] as const;

export type NotificationEventKey = (typeof NOTIFICATION_EVENTS)[number]["key"];
