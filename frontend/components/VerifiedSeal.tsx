import { Stamp } from "@/components/Stamp";

export function VerifiedSeal({ className = "" }: { className?: string }) {
  return (
    <Stamp
      tone="red"
      size="sm"
      className={className}
      title="Verified account"
    >
      <span aria-hidden="true">✓</span>
      Verified
    </Stamp>
  );
}
