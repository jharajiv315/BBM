"use client";

import { Check, ExternalLink, MapPin, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/lib/app";
import { cancelLeave, cancelOffsite, cancelOptionalHoliday, decideLeave, decideLoginRequest, decideOffsite, decideOptionalHoliday } from "@/lib/db";
import { fmtDistance, mapsLink } from "@/lib/geo";
import { fmtDateTime, fmtHHmm, fmtKey } from "@/lib/time";
import { offsiteReasonLabel, type LeaveRequest, type LeaveType, type LoginRequest, type OffsiteRequest, type OptionalHolidayRequest } from "@/lib/types";
import { Avatar, Button, Chip, ConfirmDialog, Field, inputCls, Modal, RequestChip, type Tone } from "./ui";

export const LEAVE_TONE: Record<LeaveType, Tone> = {
  casual: "pink",
  sick: "peach",
  paid: "lavender",
  unpaid: "gray",
};

export const leaveLabel = (t: LeaveType) => `${t[0].toUpperCase()}${t.slice(1)} leave`;

export const leaveRange = (l: Pick<LeaveRequest, "from" | "to">) =>
  l.from === l.to ? fmtKey(l.from, "EEE, d MMM yyyy") : `${fmtKey(l.from, "d MMM")} to ${fmtKey(l.to, "d MMM yyyy")}`;

export const leaveDays = (l: Pick<LeaveRequest, "days" | "halfDay">) =>
  l.halfDay ? "Half day" : `${l.days} working day${l.days === 1 ? "" : "s"}`;

function DecideModal({
  decision,
  subject,
  onClose,
  onConfirm,
}: {
  decision: "approved" | "rejected" | null;
  subject: string;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const approve = decision === "approved";
  return (
    <Modal
      open={!!decision}
      onClose={onClose}
      title={approve ? `Approve ${subject}?` : `Reject ${subject}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={approve ? "success" : "danger"}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(note);
              setBusy(false);
              setNote("");
            }}
          >
            {approve ? "Approve" : "Reject"}
          </Button>
        </>
      }
    >
      <Field label="Note (optional)" hint="The employee will see this note.">
        <textarea
          className={`${inputCls} h-24 resize-none py-2.5`}
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder={approve ? "Add a note if you like" : "Let them know why"}
        />
      </Field>
    </Modal>
  );
}

function DecisionLine({ by, at, note }: { by?: string; at?: string; note?: string }) {
  const { userName } = useApp();
  if (!by && !note) return null;
  return (
    <div className="mt-2 text-[15px]">
      {by && (
        <p className="text-xs text-muted">
          Decided by {userName(by)}
          {at ? ` · ${fmtDateTime(at)}` : ""}
        </p>
      )}
      {note && <p className="mt-0.5">“{note}”</p>}
    </div>
  );
}

export function LeaveCard({ leave, showPerson }: { leave: LeaveRequest; showPerson?: boolean }) {
  const { me, isAdmin, isSuper, userName, run } = useApp();
  const [decision, setDecision] = useState<"approved" | "rejected" | null>(null);
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);

  const own = leave.userId === me.id;
  // Nobody approves their own leave, not even the super admin.
  const canDecide = isAdmin && leave.status === "pending" && !own;
  const canCancel = (own || isSuper) && (leave.status === "pending" || leave.status === "approved");

  return (
    <div className="border-b border-line py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {showPerson && <Avatar name={userName(leave.userId)} size={38} />}
          <div className="min-w-0">
            {showPerson && <p className="truncate text-xl font-semibold tracking-[-0.035em]">{userName(leave.userId)}</p>}
            <p className={`text-sm ${showPerson ? "text-muted" : "!text-xl font-semibold tracking-[-0.035em]"}`}>{leaveRange(leave)}</p>
          </div>
        </div>
        <RequestChip status={leave.status} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <Chip tone={LEAVE_TONE[leave.type]} solid>
          {leaveLabel(leave.type)}
        </Chip>
        <Chip tone="gray" solid>
          {leaveDays(leave)}
        </Chip>
        {leave.demo && (
          <Chip tone="gray" solid>
            Demo
          </Chip>
        )}
      </div>
      <p className="mt-2 text-[15px] text-ink">{leave.reason}</p>
      <DecisionLine by={leave.decidedBy} at={leave.decidedAt} note={leave.note} />
      {(canDecide || canCancel) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canDecide && (
            <>
              <Button size="sm" variant="success" onClick={() => setDecision("approved")}>
                <Check size={15} /> Approve
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDecision("rejected")}>
                <X size={15} /> Reject
              </Button>
            </>
          )}
          {canCancel && (
            <Button size="sm" variant="ghost" onClick={() => setCancel(true)}>
              Cancel leave
            </Button>
          )}
        </div>
      )}
      {own && isAdmin && leave.status === "pending" && (
        <p className="mt-3 text-xs text-muted">Another admin needs to decide your own request.</p>
      )}
      <DecideModal
        decision={decision}
        subject="this leave"
        onClose={() => setDecision(null)}
        onConfirm={async (note) => {
          await run(() => decideLeave(me.id, leave.id, decision!, note), decision === "approved" ? "Leave approved." : "Leave rejected.");
          setDecision(null);
        }}
      />
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        loading={busy}
        danger
        title="Cancel this leave?"
        text={
          leave.status === "approved"
            ? "This leave is already approved. Cancelling it restores the leave balance and removes it from attendance."
            : "The request will be withdrawn."
        }
        confirmLabel="Cancel leave"
        onConfirm={async () => {
          setBusy(true);
          await run(() => cancelLeave(me.id, leave.id), "Leave cancelled.");
          setBusy(false);
          setCancel(false);
        }}
      />
    </div>
  );
}

export function LoginRequestCard({ request: r }: { request: LoginRequest }) {
  const { me, userName, run } = useApp();
  const [decision, setDecision] = useState<"approved" | "rejected" | null>(null);
  const own = r.userId === me.id;
  return (
    <div className="border-b border-line py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={userName(r.userId)} size={38} />
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold tracking-[-0.035em]">{userName(r.userId)}</p>
            <p className="text-[13px] text-muted">Asked {fmtDateTime(r.createdAt)}</p>
          </div>
        </div>
        <RequestChip status={r.status} />
      </div>
      {r.locationUnavailable || r.distance == null ? (
        <p className="mt-3 text-[15px] font-medium text-ink">Location not shared</p>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div>
            <dt className="text-[13px] text-muted">Distance from office</dt>
            <dd className="text-2xl font-semibold tracking-[-0.04em]">{fmtDistance(r.distance)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">GPS accuracy</dt>
            <dd className="text-2xl font-semibold tracking-[-0.04em]">{r.accuracy != null ? `±${Math.round(r.accuracy)} m` : "—"}</dd>
          </div>
        </dl>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip tone="sand" solid>{offsiteReasonLabel(r.reasonCategory)}</Chip>
      </div>
      <p className="mt-2 text-[15px] text-ink">
        <span className="text-muted">Note: </span>
        {r.reason || "Not given"}
      </p>
      {r.lat != null && r.lng != null && (
      <a
        href={mapsLink(r.lat, r.lng)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-berry underline-offset-2 hover:underline"
      >
        <MapPin size={15} /> Open in Google Maps <ExternalLink size={13} />
      </a>
      )}
      <DecisionLine by={r.decidedBy} at={r.decidedAt} note={r.note} />
      {r.status === "pending" &&
        (own ? (
          <p className="mt-2 text-xs text-muted">You cannot decide your own request.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="success" onClick={() => setDecision("approved")}>
              <Check size={15} /> Approve
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDecision("rejected")}>
              <X size={15} /> Reject
            </Button>
          </div>
        ))}
      <DecideModal
        decision={decision}
        subject="remote login"
        onClose={() => setDecision(null)}
        onConfirm={async (note) => {
          await run(
            () => decideLoginRequest(me.id, r.id, decision!, note),
            decision === "approved" ? "Approved. They are being logged in." : "Request rejected."
          );
          setDecision(null);
        }}
      />
    </div>
  );
}


export function OffsiteCard({ request: r }: { request: OffsiteRequest }) {
  const { me, isAdmin, isSuper, userName, run } = useApp();
  const [decision, setDecision] = useState<"approved" | "rejected" | null>(null);
  const own = r.userId === me.id;
  const canDecide = isAdmin && r.status === "pending" && !own;
  const canCancel = (own || isSuper) && (r.status === "pending" || r.status === "approved");
  return (
    <div className="border-b border-line py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={userName(r.userId)} size={38} />
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold tracking-[-0.035em]">{userName(r.userId)}</p>
            <p className="text-[13px] text-muted">
              {fmtKey(r.date, "EEE, d MMM yyyy")} · {fmtHHmm(r.from)} – {fmtHHmm(r.to)}
            </p>
          </div>
        </div>
        <RequestChip status={r.status} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip tone="sand" solid>{offsiteReasonLabel(r.reasonCategory)}</Chip>
      </div>
      {r.reason && <p className="mt-2 text-[15px] text-ink">{r.reason}</p>}
      <DecisionLine by={r.decidedBy} at={r.decidedAt} note={r.note} />
      {(canDecide || canCancel) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canDecide && (
            <>
              <Button size="sm" variant="success" onClick={() => setDecision("approved")}>
                <Check size={15} /> Approve
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDecision("rejected")}>
                <X size={15} /> Reject
              </Button>
            </>
          )}
          {canCancel && (
            <Button size="sm" variant="ghost" onClick={() => run(() => cancelOffsite(me.id, r.id), "Off-site request cancelled.")}>
              Cancel request
            </Button>
          )}
        </div>
      )}
      {own && isAdmin && r.status === "pending" && (
        <p className="mt-3 text-xs text-muted">Another admin needs to decide your own request.</p>
      )}
      <DecideModal
        decision={decision}
        subject="this off-site slot"
        onClose={() => setDecision(null)}
        onConfirm={async (note) => {
          await run(() => decideOffsite(me.id, r.id, decision!, note), decision === "approved" ? "Off-site slot approved." : "Off-site slot rejected.");
          setDecision(null);
        }}
      />
    </div>
  );
}

export function OptionalHolidayCard({ request: r }: { request: OptionalHolidayRequest }) {
  const { me, scope, isAdmin, isSuper, userName, run } = useApp();
  const [decision, setDecision] = useState<"approved" | "rejected" | null>(null);
  const holiday = scope.holidays.find((h) => h.id === r.holidayId);
  const own = r.userId === me.id;
  const canDecide = isAdmin && r.status === "pending" && !own;
  const canCancel = (own || isSuper) && (r.status === "pending" || r.status === "approved");
  return (
    <div className="border-b border-line py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={userName(r.userId)} size={38} />
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold tracking-[-0.035em]">{userName(r.userId)}</p>
            <p className="text-[13px] text-muted">
              {holiday?.name ?? "Optional holiday"} · {fmtKey(r.date, "EEE, d MMM yyyy")}
            </p>
          </div>
        </div>
        <RequestChip status={r.status} />
      </div>
      <p className="mt-2 text-[15px] text-muted">Optional festival holiday. If approved, it does not use paid leave.</p>
      <DecisionLine by={r.decidedBy} at={r.decidedAt} note={r.note} />
      {(canDecide || canCancel) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canDecide && (
            <>
              <Button size="sm" variant="success" onClick={() => setDecision("approved")}>
                <Check size={15} /> Approve
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDecision("rejected")}>
                <X size={15} /> Reject
              </Button>
            </>
          )}
          {canCancel && (
            <Button size="sm" variant="ghost" onClick={() => run(() => cancelOptionalHoliday(me.id, r.id), "Optional holiday request cancelled.")}>
              Cancel request
            </Button>
          )}
        </div>
      )}
      {own && isAdmin && r.status === "pending" && (
        <p className="mt-3 text-xs text-muted">Another admin needs to decide your own request.</p>
      )}
      <DecideModal
        decision={decision}
        subject="this optional holiday"
        onClose={() => setDecision(null)}
        onConfirm={async (note) => {
          await run(() => decideOptionalHoliday(me.id, r.id, decision!, note), decision === "approved" ? "Optional holiday approved." : "Optional holiday rejected.");
          setDecision(null);
        }}
      />
    </div>
  );
}
