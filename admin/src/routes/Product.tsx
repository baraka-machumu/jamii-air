// One product as a moderator sees it (App Flow §16.11; BR-SH-15, Kidili K6b): every photo behind the
// blur, the price, options and stock, the description, the shop (suspended or not) and its seller,
// the open reports on it and what has been done to it. Hide it from Shops (the seller sees the note
// as the reason, which is how they are told why) or put it back. Reached from Products or a report.
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { type ProductOption, type ProductPhoto, productState, tzs, useProduct } from '@/api/products';
import { reasonLabel } from '@/api/reports';
import { categoryLabel } from '@/api/sellers';
import { useModerationAction } from '@/api/moderation';
import { BackLink } from '@/components/BackLink';
import { BlurredMedia } from '@/components/BlurredMedia';
import { ErrorBanner } from '@/components/ErrorBanner';
import { ModerationList } from '@/components/ModerationList';
import { NoteDialog } from '@/components/NoteDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ageSince, count } from '@/lib/format';
import { when } from '@/lib/moderation-labels';
import { showToast } from '@/lib/toast';

interface OpenReport { reportId: string; status: string; reason: string; reporterUsername?: string; createdAt: string }

export default function Product() {
  const { id = '' } = useParams();
  const product = useProduct(id);
  const [confirming, setConfirming] = useState(false);
  const data = product.data;

  if (product.isPending) return <p className="text-muted-foreground">Loading the product…</p>;
  if (product.isError || !data) return <ErrorBanner error={product.error} onRetry={() => void product.refetch()} />;

  const photos = (data.media ?? []) as unknown as ProductPhoto[];
  const options = (data.options ?? []) as unknown as ProductOption[];
  const reports = (data.reports ?? []) as unknown as OpenReport[];
  const hidden = !!data.hiddenAt;
  const deleted = data.status === 'DELETED';

  return (
    <section>
      <BackLink to="/products">Back to products</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold">{data.name}</h1>
          <p className="text-muted-foreground">
            {categoryLabel(data.category)} · {tzs(data.priceTzs)} · sold by {data.shopName} (
            <Link className="text-primary underline-offset-4 hover:underline" to={`/users/${data.sellerId}`}>@{data.sellerUsername}</Link>)
            {data.sellerStatus !== 'ACTIVE' && <StatusBadge className="ml-2" status={data.sellerStatus} />}
          </p>
        </div>
        <StatusBadge status={productState(data)} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {data.sellerSuspendedAt && (
            <Card className="border-warning/40 p-4">
              <p className="font-medium">The shop is suspended, so none of its products are on sale.</p>
              {data.sellerSuspendedReason && <p className="text-muted-foreground">Reason given: “{data.sellerSuspendedReason}”</p>}
            </Card>
          )}

          {!!reports.length && (
            <Card className="p-4">
              <h2 className="font-semibold">Open reports</h2>
              <ul className="mt-2 space-y-1">
                {reports.map((r) => (
                  <li key={r.reportId}>
                    <Link className="text-primary underline-offset-4 hover:underline" to={`/reports/${r.reportId}`}>
                      Reported for {reasonLabel(r.reason).toLowerCase()}
                    </Link>
                    <span className="text-muted-foreground"> · {ageSince(r.createdAt)} ago{r.reporterUsername ? ` by @${r.reporterUsername}` : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-4">
            <h2 className="font-semibold">Photos</h2>
            {photos.length === 0 && <p className="mt-2 text-muted-foreground">No photos are stored.</p>}
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {photos.map((photo, i) => photo.feedUrl || photo.thumbUrl ? (
                <BlurredMedia key={photo.id} className="max-h-[320px]" src={photo.feedUrl ?? photo.thumbUrl ?? ''}
                  alt={`Photo ${i + 1} of the product`} />
              ) : (
                <p key={photo.id} className="text-muted-foreground">Photo {i + 1}: <StatusBadge status={photo.status} /></p>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Details</h2>
            {data.description ? <p className="mt-2 whitespace-pre-wrap">{data.description}</p>
              : <p className="mt-2 text-muted-foreground">No description.</p>}
            <h3 className="mt-3 font-medium">Stock</h3>
            <ul className="mt-1 text-muted-foreground tabular-nums">
              {options.map((o) => <li key={o.id}>{o.label ?? 'In stock'}: {count(o.stock)}</li>)}
            </ul>
            <p className="mt-3 text-muted-foreground">
              Delivery {data.deliveryFeeTzs > 0 ? `${tzs(data.deliveryFeeTzs)} per order` : 'free'} · pick-up {data.pickupAllowed ? 'allowed' : 'not allowed'}
              {' '}· {data.shopRegion} · listed {when(data.createdAt)}
              {data.deletedAt && ` · deleted by the seller ${when(data.deletedAt)}`}
            </p>
            {data.hiddenReason && <p className="mt-1">The seller is told: “{data.hiddenReason}”</p>}
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Moderation history</h2>
            {data.history?.length
              ? <ModerationList entries={data.history} />
              : <p className="mt-2 text-muted-foreground">Nothing has been done to this product.</p>}
          </Card>
        </div>

        <Card className="h-fit p-4">
          <h2 className="font-semibold">Actions</h2>
          {deleted ? (
            <p className="mt-2 text-muted-foreground">The seller deleted this product; it is not in Shops.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <Button variant={hidden ? 'outline' : 'destructive'} onClick={() => setConfirming(true)}>
                {hidden ? 'Put back on sale' : 'Hide from Shops'}
              </Button>
              <Link className="text-primary underline-offset-4 hover:underline" to={`/users/${data.sellerId}`}>
                Open the seller’s account
              </Link>
            </div>
          )}
        </Card>
      </div>

      {confirming && (
        <HideDialog id={data.productId} hidden={hidden} onClose={() => setConfirming(false)}
          onDone={() => { setConfirming(false); showToast(hidden ? 'Product back on sale' : 'Product hidden'); }} />
      )}
    </section>
  );
}

function HideDialog({ id, hidden, onClose, onDone }: { id: string; hidden: boolean; onClose: () => void; onDone: () => void }) {
  const action = useModerationAction(hidden ? 'unhideProduct' : 'hideProduct', id);
  return (
    <NoteDialog
      title={hidden ? 'Put this product back on sale?' : 'Hide this product?'}
      description={hidden
        ? 'It shows in Shops again, unless the seller has paused it.'
        : 'It disappears from Shops at once. The seller still sees it in My shop, with your note as the reason.'}
      confirmLabel={hidden ? 'Put back' : 'Hide'}
      destructive={!hidden}
      pending={action.isPending}
      error={action.error}
      onClose={onClose}
      onConfirm={({ note }) => action.mutate({ note }, { onSuccess: onDone })}
    />
  );
}
