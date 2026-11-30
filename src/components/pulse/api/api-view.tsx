"use client";

import { useState, useTransition } from "react";
import { createTokenAction, revokeTokenAction, rotateTokenAction } from "@/app/(app)/me/api/actions";
import { Badge, type BadgeTone } from "@/components/badge";
import { Button } from "@/components/button";
import { Checkbox } from "@/components/checkbox";
import { Dialog } from "@/components/dialog";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { toast } from "@/components/toast-stack";
import type { TokenView } from "@/modules/api-access/application/tokens";
import { API_SCOPES, SCOPE_LABELS, type ApiScope } from "@/modules/api-access/domain/scopes";

const H2 = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";
const STATUS: Record<TokenView["status"], { label: string; tone: BadgeTone }> = {
  active: { label: "Active", tone: "success" },
  revoked: { label: "Revoked", tone: "neutral" },
  expired: { label: "Expired", tone: "warning" },
};
const EXPIRY = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "never", label: "Never" },
];

type Secret = { name: string; value: string };
type Confirm = { kind: "revoke" | "rotate"; token: TokenView };

export function ApiView({ tokens, tz }: { tokens: TokenView[]; tz: string }) {
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [pending, startTransition] = useTransition();

  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: tz }).format(new Date(iso))
      : null;

  function runConfirmed() {
    if (!confirm) return;
    const { kind, token } = confirm;
    startTransition(async () => {
      try {
        if (kind === "revoke") {
          const res = await revokeTokenAction({ id: token.id });
          if (!res.ok) return void toast(res.error);
          toast("Token revoked");
        } else {
          const res = await rotateTokenAction({ id: token.id });
          if (!res.ok) return void toast(res.error);
          setSecret({ name: res.data.token.name, value: res.data.secret });
        }
        setConfirm(null);
      } catch {
        toast("Couldn't reach the server. Try again.");
      }
    });
  }

  return (
    <div className="space-y-8">
      <section aria-label="About" className="space-y-3">
        <p className="max-w-prose text-[13.5px] leading-relaxed text-muted-foreground">
          A token lets a script or app read your PULSE data. It can only read, and only the areas you allow. Treat it like a password: anyone who has
          it can read that data until you revoke it. The full token is shown once, when you create it.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => setCreating(true)}>
            Create token
          </Button>
          <a href="/api/v1/openapi.json" className="text-[13px] text-primary underline-offset-4 hover:underline">
            API description (OpenAPI)
          </a>
        </div>
      </section>

      <section aria-label="Tokens" className="border-t border-border pt-4">
        <h2 className={H2}>Your tokens</h2>
        {tokens.length === 0 ? (
          <p className="mt-3 text-[13.5px] text-muted-foreground">No tokens yet.</p>
        ) : (
          <ul className="mt-1 divide-y divide-border border-b border-border">
            {tokens.map((t) => {
              const status = STATUS[t.status];
              return (
                <li key={t.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[15px] font-medium">{t.name}</span>
                      <Badge tone={status.tone} size="sm">
                        {status.label}
                      </Badge>
                    </div>
                    {t.status === "active" && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setConfirm({ kind: "rotate", token: t })}>
                          Rotate
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => setConfirm({ kind: "revoke", token: t })}>
                          Revoke
                        </Button>
                      </div>
                    )}
                  </div>
                  <p className="font-mono text-[12.5px] text-muted-foreground">{t.prefix}…</p>
                  <p className="text-[12.5px] text-muted-foreground">{t.scopes.map((s) => SCOPE_LABELS[s as ApiScope]?.label ?? s).join(", ")}</p>
                  <p className="text-[12.5px] text-muted-foreground tabular-nums">
                    Created {when(t.createdAt)} · {t.lastUsedAt ? `Last used ${when(t.lastUsedAt)}` : "Never used"} ·{" "}
                    {t.expiresAt ? `${t.status === "expired" ? "Expired" : "Expires"} ${when(t.expiresAt)}` : "No expiry"}
                    {t.revokedAt ? ` · Revoked ${when(t.revokedAt)}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {creating && (
        <CreateDialog
          onClose={() => setCreating(false)}
          onCreated={(s) => {
            setCreating(false);
            setSecret(s);
          }}
        />
      )}

      {secret && <SecretDialog secret={secret} onClose={() => setSecret(null)} />}

      <Dialog
        open={confirm !== null}
        onOpenChange={(o) => !o && !pending && setConfirm(null)}
        title={confirm?.kind === "rotate" ? "Rotate this token?" : "Revoke this token?"}
        description={
          confirm?.kind === "rotate"
            ? `"${confirm.token.name}" stops working straight away and you get a new token with the same access. Update anything that uses it.`
            : confirm
              ? `"${confirm.token.name}" stops working straight away. This can't be undone.`
              : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)} disabled={pending}>
              Cancel
            </Button>
            <Button variant={confirm?.kind === "revoke" ? "destructive" : "primary"} onClick={runConfirmed} loading={pending}>
              {confirm?.kind === "rotate" ? "Rotate" : "Revoke"}
            </Button>
          </>
        }
      />
    </div>
  );
}

function CreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (s: Secret) => void }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ReadonlySet<ApiScope>>(new Set());
  const [expiry, setExpiry] = useState("90");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await createTokenAction({ name, scopes: [...scopes], expiresInDays: expiry === "never" ? null : Number(expiry) });
        if (!res.ok) return void setError(res.error);
        onCreated({ name: res.data.token.name, value: res.data.secret });
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !pending && onClose()}
      title="Create a token"
      description="It can read the areas you tick, and nothing else."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={pending}>
            Create
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input label="Name" value={name} onValueChange={setName} placeholder="Home dashboard" maxLength={60} autoComplete="off" />
        <fieldset className="space-y-2">
          <legend className="text-[13px] font-medium">Can read</legend>
          {API_SCOPES.map((s) => (
            <Checkbox
              key={s}
              size="sm"
              checked={scopes.has(s)}
              onCheckedChange={(on) =>
                setScopes((prev) => {
                  const next = new Set(prev);
                  if (on) next.add(s);
                  else next.delete(s);
                  return next;
                })
              }
              label={SCOPE_LABELS[s].label}
              description={SCOPE_LABELS[s].description}
            />
          ))}
        </fieldset>
        <Select label="Expires" options={EXPIRY} value={expiry} onValueChange={setExpiry} />
        {error && (
          <p role="alert" className="text-[13px] text-destructive">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function SecretDialog({ secret, onClose }: { secret: Secret; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret.value);
      setCopied(true);
    } catch {
      toast("Couldn't copy. Select the token and copy it by hand.");
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      dismissible={false}
      title="Copy your token now"
      description={`This is the only time you will see the full token for "${secret.name}". If you lose it, create a new one.`}
      footer={<Button onClick={onClose}>{copied ? "Done" : "I've saved it"}</Button>}
    >
      <div className="space-y-3">
        <code className="block rounded-md border border-border bg-muted px-3 py-2.5 font-mono text-[12.5px] break-all select-all">{secret.value}</code>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy token"}
        </Button>
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          Use it as <span className="font-mono">Authorization: Bearer &lt;token&gt;</span>. Keep it out of shared code and screenshots.
        </p>
      </div>
    </Dialog>
  );
}
