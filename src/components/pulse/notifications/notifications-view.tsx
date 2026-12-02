"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { updateRuleAction } from "@/app/(app)/me/notifications/actions";
import { Switch } from "@/components/switch";
import { toast } from "@/components/toast-stack";
import { describeSchedule } from "@/modules/notifications/domain/describe";
import type { QuietHours } from "@/modules/notifications/domain/types";
import type { RuleDto } from "@/modules/notifications/infrastructure/rules-repository";
import { ANDROID_REMINDERS_CHANGED, inPulseAndroid } from "../android-bridge";
import { AndroidReminderSettings } from "./android-reminder-settings";
import { PauseControls } from "./pause-controls";
import { PushStatus } from "./push-status";
import { QuietHoursSection } from "./quiet-hours-section";
import { KIND_LABEL, groupRules } from "./rule-meta";
import { RuleSheet } from "./rule-sheet";

// The native bridge, when present, is installed before the first page script runs.
const subscribeAndroid = () => () => undefined;

function RuleRow({ rule, onEdit }: { rule: RuleDto; onEdit: () => void }) {
  const router = useRouter();
  const toggle = async (enabled: boolean) => {
    const res = await updateRuleAction({ id: rule.id, baseVersion: rule.version, enabled });
    if (!res.ok) {
      toast.error(res.error);
      if (res.code === "conflict") router.refresh();
      throw new Error(res.error);
    }
    router.refresh();
  };
  return (
    <li className="flex min-h-14 items-center justify-between gap-3 border-b border-border py-3">
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
        <span className="block text-[15px]">{KIND_LABEL[rule.kind]}</span>
        <span className="block text-[12.5px] text-muted-foreground">{describeSchedule(rule.schedule)}</span>
      </button>
      <Switch size="md" checked={rule.enabled} onCheckedChange={toggle} aria-label={`${KIND_LABEL[rule.kind]} reminder`} />
    </li>
  );
}

export function NotificationsView({
  rules,
  quietHours,
  deviceCount,
  pausedUntil,
  tz,
}: {
  rules: RuleDto[];
  quietHours: QuietHours | null;
  deviceCount: number;
  pausedUntil: string | null;
  tz: string;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const android = useSyncExternalStore(subscribeAndroid, inPulseAndroid, () => false);
  const editing = rules.find((r) => r.id === editingId) ?? null;

  useEffect(() => {
    if (android) window.dispatchEvent(new Event(ANDROID_REMINDERS_CHANGED));
  }, [android, rules, quietHours, pausedUntil, tz]);

  return (
    <div className="space-y-8">
      {android ? <AndroidReminderSettings tz={tz} /> : <PushStatus deviceCount={deviceCount} />}
      <PauseControls pausedUntil={pausedUntil} tz={tz} />
      <QuietHoursSection quietHours={quietHours} />
      {groupRules(rules).map((group) => (
        <section key={group.title} aria-label={group.title} className="border-t border-border">
          <h2 className="pt-4 text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{group.title}</h2>
          <ul className="mt-1">
            {group.rules.map((rule) => (
              <RuleRow key={rule.id} rule={rule} onEdit={() => setEditingId(rule.id)} />
            ))}
          </ul>
        </section>
      ))}
      <RuleSheet rule={editing} onClose={() => setEditingId(null)} />
    </div>
  );
}
