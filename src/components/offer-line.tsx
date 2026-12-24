import { OfferBadge } from "@/components/status-badge";
import type { OfferStatus } from "@/generated/prisma/enums";
import { formatDate, formatInr } from "@/lib/format";

/** What was offered and how the offer stands, in the words of whoever reads the page (`label`). */
export function OfferLine({
  offer,
  label,
}: {
  offer: { offerPackage: number; joiningDate?: string; status: OfferStatus };
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p>
        Offer: <strong className="font-semibold">{formatInr(offer.offerPackage)} a year</strong>
        {offer.joiningDate && `, joining ${formatDate(offer.joiningDate)}`}
      </p>
      <OfferBadge status={offer.status} label={label} />
    </div>
  );
}
