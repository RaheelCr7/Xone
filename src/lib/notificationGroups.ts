import { NOTIFICATION_EVENTS, type NotificationEventKey } from "@/lib/notificationEvents";

export interface NotificationGroup {
   key: string;
   title: string;
   description: string;
   eventKeys: NotificationEventKey[];
}

// Every key in NOTIFICATION_EVENTS must appear in exactly one group (enforced by notificationGroups.test.ts).
export const NOTIFICATION_GROUPS: NotificationGroup[] = [
   {
      key: "scores",
      title: "Scores and reviews",
      description: "Approvals and requests about scores",
      eventKeys: ["SCORE_SUBMITTED", "SCORE_APPROVED", "SCORE_REJECTED", "CONCERN_RAISED", "CONCERN_RESOLVED"],
   },
   {
      key: "accounts",
      title: "Accounts",
      description: "Sign-in and profile changes made by an admin",
      eventKeys: ["USER_CREATED", "PASSWORD_RESET", "PROFILE_UPDATED", "ACCOUNT_SUSPENDED"],
   },
   {
      key: "reminders",
      title: "Reminders",
      description: "Automatic nudges when something is waiting",
      eventKeys: ["REMINDER_UNSCORED_TEAM", "REMINDER_STALE_APPROVAL", "REMINDER_STALE_CONCERN"],
   },
   {
      key: "assignments",
      title: "Project assignments",
      description: "When someone joins, moves or leaves a project",
      eventKeys: [
         "RESOURCE_ASSIGNED",
         "RESOURCE_MOVED",
         "RESOURCE_TEAM_LEAD_CHANGED",
         "RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED",
         "RESOURCE_RELEASE_SCHEDULED",
         "RESOURCE_RELEASE_CHANGED",
         "RESOURCE_RELEASED",
      ],
   },
   {
      key: "requests",
      title: "Resource requests",
      description: "Asking for people for a project",
      eventKeys: [
         "RESOURCE_REQUEST_CREATED",
         "RESOURCE_REQUEST_UNDER_REVIEW",
         "RESOURCE_REQUEST_PARTIALLY_FULFILLED",
         "RESOURCE_REQUEST_FULFILLED",
         "RESOURCE_REQUEST_REJECTED",
         "RESOURCE_REQUEST_CANCELLED",
         "RESOURCE_CANDIDATE_PROPOSED",
      ],
   },
   {
      key: "leave",
      title: "Leave",
      description: "Leave requests and decisions",
      eventKeys: ["LEAVE_REQUESTED", "LEAVE_DECIDED", "LEAVE_CANCELLED"],
   },
];

export interface NotificationEventInfo {
   key: NotificationEventKey;
   label: string;
   description: string;
}

export const NOTIFICATION_EVENT_INFO: Record<NotificationEventKey, NotificationEventInfo> = Object.fromEntries(
   NOTIFICATION_EVENTS.map((e) => [e.key, { key: e.key, label: e.label, description: e.description }]),
) as Record<NotificationEventKey, NotificationEventInfo>;

export function countChangedEvents(saved: ReadonlySet<string>, draft: ReadonlySet<string>): number {
   let changed = 0;
   for (const event of NOTIFICATION_EVENTS) {
      if (saved.has(event.key) !== draft.has(event.key)) changed++;
   }
   return changed;
}
