"use client";
import { SCORING_ENABLED, isScoringEvent } from "@/lib/features";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { NOTIFICATION_EVENT_INFO, NOTIFICATION_GROUPS, countChangedEvents } from "@/lib/notificationGroups";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";

type Action = (formData: FormData) => Promise<void>;
type Cadence = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL";

interface PolicyValues {
   dangerThresholdPercent: number;
   dangerConsecutiveWeeks: number;
   defaultReviewFrequency: Cadence;
}

interface Props {
   policy: PolicyValues;
   enabledEvents: string[];
   smtpConfigured: boolean;
   policyAction: Action;
   notificationsAction: Action;
   remindersAction: Action;
}

const CADENCES: { value: Cadence; label: string }[] = [
   { value: "WEEKLY", label: "Weekly" },
   { value: "MONTHLY", label: "Monthly" },
   { value: "QUARTERLY", label: "Quarterly" },
   { value: "ANNUAL", label: "Annual" },
];

const cardClass = "mt-4 rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)]";
const stepBtn = "h-9 w-9 text-lg text-slate-600 transition-colors hover:bg-slate-100";

export default function AdminSettingsManager({
   policy,
   enabledEvents,
   smtpConfigured,
   policyAction,
   notificationsAction,
   remindersAction,
}: Props) {
   return (
      <div>
         {SCORING_ENABLED && <PolicyCard
            key={`${policy.dangerThresholdPercent}-${policy.dangerConsecutiveWeeks}-${policy.defaultReviewFrequency}`}
            policy={policy}
            action={policyAction}
         />}
         <NotificationsCard
            key={[...enabledEvents].sort().join(",")}
            enabledEvents={enabledEvents}
            smtpConfigured={smtpConfigured}
            action={notificationsAction}
         />
         {SCORING_ENABLED && <RemindersCard action={remindersAction} />}
      </div>
   );
}

function Stepper({
   name,
   value,
   min,
   max,
   step,
   label,
   onChange,
}: {
   name: string;
   value: number;
   min: number;
   max?: number;
   step: number;
   label: string;
   onChange: (next: number) => void;
}) {
   const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min, n));
   return (
      <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200">
         <button type="button" aria-label={`Lower ${label}`} onClick={() => onChange(clamp(value - step))} className={stepBtn}>
            −
         </button>
         <input
            name={name}
            type="number"
            inputMode="numeric"
            aria-label={label}
            min={min}
            max={max}
            step={1}
            required
            value={Number.isFinite(value) ? value : ""}
            onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
            className="h-9 w-14 border-x border-slate-200 bg-transparent text-center text-sm font-medium text-ink [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
         />
         <button type="button" aria-label={`Raise ${label}`} onClick={() => onChange(clamp(value + step))} className={stepBtn}>
            +
         </button>
      </div>
   );
}

function PolicyCard({ policy, action }: { policy: PolicyValues; action: Action }) {
   const [threshold, setThreshold] = useState(policy.dangerThresholdPercent);
   const [reviews, setReviews] = useState(policy.dangerConsecutiveWeeks);
   const [cadence, setCadence] = useState<Cadence>(policy.defaultReviewFrequency);

   const dirty =
      threshold !== policy.dangerThresholdPercent ||
      reviews !== policy.dangerConsecutiveWeeks ||
      cadence !== policy.defaultReviewFrequency;
   const valid = Number.isFinite(threshold) && Number.isFinite(reviews) && reviews >= 1;

   function discard() {
      setThreshold(policy.dangerThresholdPercent);
      setReviews(policy.dangerConsecutiveWeeks);
      setCadence(policy.defaultReviewFrequency);
   }

   return (
      <form action={action} data-testid="policy-card" className={cardClass}>
         <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">Scoring policy</h2>
            {dirty && <span data-testid="policy-dirty" className="text-xs text-amber-600">Unsaved changes</span>}
         </div>
         <p className="mt-1 text-sm text-slate-500">When someone should be flagged for review, and how often scores are collected.</p>

         <p data-testid="policy-sentence" className="mt-4 rounded-xl bg-primary/10 px-4 py-3 text-sm text-primary">
            Someone is flagged for review when their last{" "}
            <strong className="font-semibold">{Number.isFinite(reviews) ? reviews : "?"}</strong>{" "}
            approved {reviews === 1 ? "review is" : "reviews are"} all below{" "}
            <strong className="font-semibold">{Number.isFinite(threshold) ? threshold : "?"}%</strong>.
         </p>

         <div className="mt-4 flex flex-wrap items-start gap-6">
            <div>
               <p className="mb-1 text-xs text-slate-500">Flag when score is below (%)</p>
               <Stepper name="dangerThresholdPercent" value={threshold} min={0} max={100} step={5} label="threshold" onChange={setThreshold} />
            </div>
            <div>
               <p className="mb-1 text-xs text-slate-500">Number of reviews in a row</p>
               <Stepper name="dangerConsecutiveWeeks" value={reviews} min={1} step={1} label="number of reviews" onChange={setReviews} />
            </div>
            <div>
               <p className="mb-1 text-xs text-slate-500">Default scoring cadence</p>
               <div role="radiogroup" aria-label="Default scoring cadence" className="inline-flex overflow-hidden rounded-xl border border-slate-200">
                  {CADENCES.map((c) => (
                     <button
                        key={c.value}
                        type="button"
                        role="radio"
                        aria-checked={cadence === c.value}
                        data-testid={`cadence-${c.value}`}
                        onClick={() => setCadence(c.value)}
                        className={`h-9 px-3 text-sm transition-colors ${cadence === c.value ? "bg-primary/10 font-medium text-primary" : "text-slate-600 hover:bg-slate-100"}`}
                     >
                        {c.label}
                     </button>
                  ))}
               </div>
               <input type="hidden" name="defaultReviewFrequency" value={cadence} />
            </div>
         </div>

         <p className="mt-3 text-xs text-slate-500">
            Only applies to employee roles that have the warning policy turned on. The cadence pre-fills the type when a new review
            period is created on KPIs &amp; Reviews, and can still be changed per period.
         </p>

         {dirty && (
            <div className="mt-4 flex gap-2">
               <Button type="submit" disabled={!valid}>Save scoring policy</Button>
               <Button type="button" variant="ghost" onClick={discard}>Discard</Button>
            </div>
         )}
      </form>
   );
}

function NotificationsCard({
   enabledEvents,
   smtpConfigured,
   action,
}: {
   enabledEvents: string[];
   smtpConfigured: boolean;
   action: Action;
}) {
   const savedSet = new Set(enabledEvents);
   const [draft, setDraft] = useState<Set<string>>(() => new Set(enabledEvents));
   const [open, setOpen] = useState<Set<string>>(() => new Set([NOTIFICATION_GROUPS[0].key]));
   const [query, setQuery] = useState("");

   const changed = countChangedEvents(savedSet, draft);
   const q = query.trim().toLowerCase();

   function toggleEvent(key: string) {
      setDraft((prev) => {
         const next = new Set(prev);
         if (next.has(key)) next.delete(key);
         else next.add(key);
         return next;
      });
   }

   function setGroup(keys: readonly string[], on: boolean) {
      setDraft((prev) => {
         const next = new Set(prev);
         for (const k of keys) {
            if (on) next.add(k);
            else next.delete(k);
         }
         return next;
      });
   }

   function toggleOpen(key: string) {
      setOpen((prev) => {
         const next = new Set(prev);
         if (next.has(key)) next.delete(key);
         else next.add(key);
         return next;
      });
   }

   const visibleGroups = NOTIFICATION_GROUPS.filter(group => SCORING_ENABLED || !["scores", "reminders"].includes(group.key)).map((group) => ({
      group,
      events: group.eventKeys
         .map((k) => NOTIFICATION_EVENT_INFO[k])
         .filter((e) => !q || `${e.label} ${e.description} ${group.title}`.toLowerCase().includes(q)),
   })).filter((g) => g.events.length > 0);

   return (
      <form action={action} data-testid="notifications-card" className={cardClass}>
         <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">Email notifications</h2>
            <span
               data-testid="smtp-status"
               className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${smtpConfigured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
            >
               {smtpConfigured ? "Email server connected" : "Email server not set up"}
            </span>
            {changed > 0 && <span data-testid="notifications-dirty" className="text-xs text-amber-600">Unsaved changes</span>}
         </div>
         <p className="mt-1 text-sm text-slate-500">
            {smtpConfigured
               ? "Turn events on or off for everyone. People without an email address never get one."
               : "No email server (SMTP) is connected, so emails are only written to the log. People without an email address never get one."}
         </p>

         <div className="mt-4 flex flex-wrap items-center gap-3">
            <input
               type="search"
               value={query}
               onChange={(e) => setQuery(e.target.value)}
               placeholder="Search events, e.g. leave"
               aria-label="Search notification events"
               className="min-w-[12rem] flex-1 rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-sm"
            />
            <span data-testid="notifications-total" className="text-xs text-slate-500">
               {NOTIFICATION_EVENTS.filter(event => (SCORING_ENABLED || !isScoringEvent(event.key)) && draft.has(event.key)).length} of {NOTIFICATION_EVENTS.filter(event => SCORING_ENABLED || !isScoringEvent(event.key)).length} on
            </span>
         </div>

         <div className="mt-2">
            {visibleGroups.length === 0 && <p className="py-4 text-sm text-slate-500">No event matches your search.</p>}
            {visibleGroups.map(({ group, events }) => {
               const onCount = group.eventKeys.filter((k) => draft.has(k)).length;
               const allOn = onCount === group.eventKeys.length;
               const isOpen = Boolean(q) || open.has(group.key);
               return (
                  <section key={group.key} data-testid="notification-group" className="border-t border-slate-100">
                     <div className="flex items-center gap-3 py-3">
                        <button
                           type="button"
                           aria-expanded={isOpen}
                           onClick={() => toggleOpen(group.key)}
                           className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                           <span aria-hidden="true" className="text-xs text-slate-400">{isOpen ? "▾" : "▸"}</span>
                           <span className="min-w-0">
                              <span className="block text-sm font-medium text-ink">{group.title}</span>
                              <span className="block text-xs text-slate-500">{group.description}</span>
                           </span>
                        </button>
                        <span className="shrink-0 text-xs text-slate-500">{onCount} of {group.eventKeys.length} on</span>
                        <Switch
                           on={allOn}
                           label={`Turn all ${group.title} ${allOn ? "off" : "on"}`}
                           testId={`group-switch-${group.key}`}
                           onClick={() => setGroup(group.eventKeys, !allOn)}
                        />
                     </div>
                     {isOpen && (
                        <div className="pb-2 pl-5">
                           {events.map((event) => {
                              const isOn = draft.has(event.key);
                              const isChanged = isOn !== savedSet.has(event.key);
                              return (
                                 <div key={event.key} className={`flex items-center gap-3 rounded-lg px-2 py-2 ${isChanged ? "bg-amber-50/60" : ""}`}>
                                    <div className="min-w-0 flex-1">
                                       <p className="text-sm font-medium text-ink">{event.label}</p>
                                       <p className="text-xs text-slate-500">{event.description}</p>
                                    </div>
                                    <Switch on={isOn} label={event.label} testId={`switch-${event.key}`} onClick={() => toggleEvent(event.key)} />
                                 </div>
                              );
                           })}
                        </div>
                     )}
                  </section>
               );
            })}
         </div>

         {NOTIFICATION_EVENTS.filter((e) => draft.has(e.key)).map((e) => (
            <input key={e.key} type="hidden" name={e.key} value="on" />
         ))}

         {changed > 0 && (
            <div data-testid="notifications-bar" className="mt-4 flex flex-wrap items-center gap-2">
               <Button type="submit">Save notifications</Button>
               <Button type="button" variant="ghost" onClick={() => setDraft(new Set(enabledEvents))}>Discard</Button>
               <span className="text-xs text-slate-500">
                  {changed} {changed === 1 ? "change" : "changes"} not saved
               </span>
            </div>
         )}
      </form>
   );
}

function Switch({ on, label, testId, onClick }: { on: boolean; label: string; testId: string; onClick: () => void }) {
   return (
      <button
         type="button"
         role="switch"
         aria-checked={on}
         aria-label={label}
         data-testid={testId}
         onClick={onClick}
         className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-primary" : "bg-slate-300"}`}
      >
         <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[1.125rem]" : "left-0.5"}`} />
      </button>
   );
}

function RemindersCard({ action }: { action: Action }) {
   const [confirming, setConfirming] = useState(false);
   return (
      <section data-testid="reminders-card" className={cardClass}>
         <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">Reminders</h2>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">Runs every day</span>
         </div>
         <p className="mt-1 text-sm text-slate-500">Reminders go out automatically once a day. You can also send them now.</p>
         <ul className="mt-3 space-y-1 text-sm text-ink">
            <li>Managers with team members who are not scored yet</li>
            <li>Approvers with a score waiting 3 or more days</li>
            <li>Managers and leadership with a request open 3 or more days</li>
         </ul>

         <div className="mt-4">
            {confirming ? (
               <form action={action} data-testid="reminders-confirm" className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-slate-600">Send reminders to everyone who is due one right now?</span>
                  <Button type="submit">Yes, send now</Button>
                  <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
               </form>
            ) : (
               <Button type="button" variant="secondary" data-testid="reminders-send" onClick={() => setConfirming(true)}>
                  Send reminders now
               </Button>
            )}
         </div>

         <details className="mt-4">
            <summary className="cursor-pointer text-xs text-slate-500">For developers</summary>
            <p className="mt-2 text-xs text-slate-500">
               The daily run is set under <code className="rounded bg-slate-100 px-1 py-0.5">crons</code> in vercel.json. An outside
               scheduler can call <code className="rounded bg-slate-100 px-1 py-0.5">POST /api/cron/reminders</code> with an{" "}
               <code className="rounded bg-slate-100 px-1 py-0.5">x-cron-secret</code> header set to{" "}
               <code className="rounded bg-slate-100 px-1 py-0.5">CRON_SECRET</code>.
            </p>
         </details>
      </section>
   );
}
