import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Copy, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api-client';
import { m } from '@/paraglide/messages.js';
import { useConfirm } from '@/hooks/use-confirm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { FeatureGate } from '../-feature-gate';
import { affiliateErrorMessage, BackToAffiliates, copyText } from './-shared';

type Coupon = {
  id: string;
  code: string;
  discountPercent: number;
  isDefault: boolean;
};

type CouponsResponse = {
  affiliate: {
    approved: boolean;
    /** Largest buyer discount allowed; 0 means coupons are off. */
    maxDiscountPercent: number;
  } | null;
  coupons: Coupon[];
};

const COUPON_CODE_PATTERN = /^[A-Z0-9_-]{4,32}$/;

function CouponsPage() {
  const queryClient = useQueryClient();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [couponCode, setCouponCode] = useState('');
  // A string so the field can be cleared while typing.
  const [discountInput, setDiscountInput] = useState('');
  const [formError, setFormError] = useState('');

  const query = useQuery({
    queryKey: ['affiliate-coupons'],
    queryFn: () => apiGet<CouponsResponse>('/api/affiliates/coupons'),
  });
  const affiliate = query.data?.affiliate;
  const coupons = query.data?.coupons ?? [];
  // Same bounds as the server: 1% up to the admin's max (0 = coupons off).
  const maxDiscount = affiliate?.maxDiscountPercent ?? 0;
  const couponsOff = maxDiscount <= 0;
  const bounds = { min: 1, max: maxDiscount };

  const discount =
    discountInput.trim() === '' ? NaN : Number(discountInput.trim());
  const discountValid =
    Number.isInteger(discount) && discount >= 1 && discount <= maxDiscount;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['affiliate-coupons'] });
    queryClient.invalidateQueries({ queryKey: ['affiliate-invite-codes'] });
    queryClient.invalidateQueries({ queryKey: ['affiliates'] });
  };

  const openForm = (coupon: Coupon | null) => {
    setEditing(coupon);
    setCouponCode(coupon?.code ?? '');
    setDiscountInput(
      String(Math.min(coupon?.discountPercent ?? maxDiscount, maxDiscount))
    );
    setFormError('');
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        couponCode: couponCode.trim().toUpperCase(),
        discountPercent: discount,
      };
      return editing
        ? apiPut('/api/affiliates/coupons', { id: editing.id, ...payload })
        : apiPost('/api/affiliates/coupons', payload);
    },
    onSuccess: () => {
      toast.success(m['affiliates.coupons.saved']());
      setFormOpen(false);
      refresh();
    },
    onError: (e: Error) => {
      const message = affiliateErrorMessage(e.message, 'coupon', bounds);
      setFormError(message);
      toast.error(message);
    },
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) =>
      apiPut('/api/affiliates/coupons', { id, setDefault: true }),
    onSuccess: () => {
      toast.success(m['affiliates.coupons.default_saved']());
      refresh();
    },
    onError: (e: Error) =>
      toast.error(affiliateErrorMessage(e.message, 'coupon', bounds)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiDelete(`/api/affiliates/coupons?id=${encodeURIComponent(id)}`),
    onSuccess: () => {
      toast.success(m['affiliates.coupons.deleted']());
      refresh();
    },
    onError: (e: Error) =>
      toast.error(affiliateErrorMessage(e.message, 'coupon', bounds)),
  });

  async function handleDelete(coupon: Coupon) {
    const ok = await confirm({
      title: m['affiliates.coupons.delete_title'](),
      description: m['affiliates.coupons.delete_confirm']({
        code: coupon.code,
      }),
      confirmLabel: m['affiliates.delete'](),
      destructive: true,
    });
    if (ok) deleteMutation.mutate(coupon.id);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!COUPON_CODE_PATTERN.test(couponCode.trim().toUpperCase())) {
      setFormError(m['affiliates.errors.invalid_coupon_code']());
      return;
    }
    if (!discountValid) {
      setFormError(m['affiliates.errors.invalid_discount'](bounds));
      return;
    }
    setFormError('');
    saveMutation.mutate();
  }

  if (query.isPending) {
    return <div className="text-muted-foreground p-6">…</div>;
  }

  if (!affiliate?.approved) {
    return (
      <div className="space-y-4 p-6">
        <BackToAffiliates />
        <p className="text-muted-foreground text-sm">
          {query.isError
            ? affiliateErrorMessage(query.error?.message ?? '')
            : m['affiliates.errors.not_approved']()}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 md:max-w-3xl">
      <BackToAffiliates />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">
            {m['affiliates.coupons.title']()}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {couponsOff
              ? m['affiliates.coupon.disabled']()
              : m['affiliates.coupons.intro']({ max: maxDiscount })}
          </p>
        </div>
        {!couponsOff ? (
          <Button onClick={() => openForm(null)} className="gap-2">
            <Plus className="size-4" />
            {m['affiliates.coupons.new']()}
          </Button>
        ) : null}
      </div>

      {coupons.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-sm">
            {m['affiliates.coupons.empty']()}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {coupons.map((coupon) => (
            <Card key={coupon.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CardTitle className="font-mono text-lg">
                      {coupon.code}
                    </CardTitle>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(coupon.code, m['affiliates.coupon.copied']())
                      }
                      title={m['affiliates.coupon.copy']()}
                      aria-label={m['affiliates.coupon.copy']()}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Copy className="size-4" />
                    </button>
                    {coupon.isDefault ? (
                      <Badge variant="secondary">
                        {m['affiliates.default_badge']()}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!coupon.isDefault ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        disabled={defaultMutation.isPending}
                        onClick={() => defaultMutation.mutate(coupon.id)}
                      >
                        <Star className="size-3.5" />
                        {m['affiliates.set_default']()}
                      </Button>
                    ) : null}
                    {!couponsOff ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => openForm(coupon)}
                      >
                        <Pencil className="size-3.5" />
                        {m['affiliates.edit']()}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1.5"
                      disabled={deleteMutation.isPending}
                      onClick={() => handleDelete(coupon)}
                    >
                      <Trash2 className="size-3.5" />
                      {m['affiliates.delete']()}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-1">
                <p className="text-muted-foreground text-sm">
                  {m['affiliates.coupon.discount']({
                    discount: Math.min(coupon.discountPercent, maxDiscount),
                  })}
                </p>
                {coupon.isDefault ? (
                  <p className="text-muted-foreground text-xs">
                    {m['affiliates.coupons.default_tip']()}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <DialogHeader>
              <DialogTitle>
                {editing
                  ? m['affiliates.coupons.edit_title']()
                  : m['affiliates.coupons.new_title']()}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-2">
              <Label htmlFor="coupon-code">
                {m['affiliates.coupons.code_label']()}
              </Label>
              <Input
                id="coupon-code"
                value={couponCode}
                maxLength={32}
                className="font-mono uppercase"
                onChange={(e) => {
                  setCouponCode(e.target.value.toUpperCase());
                  setFormError('');
                }}
                placeholder={m['affiliates.coupons.code_placeholder']()}
              />
              <p className="text-muted-foreground text-xs">
                {m['affiliates.coupons.code_tip']()}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="coupon-discount">
                {m['affiliates.coupons.discount_label']()}
              </Label>
              <div className="relative">
                <Input
                  id="coupon-discount"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={maxDiscount}
                  step={1}
                  value={discountInput}
                  className="pr-8"
                  onChange={(e) => {
                    setDiscountInput(e.target.value);
                    setFormError('');
                  }}
                />
                <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                  %
                </span>
              </div>
              <p className="text-muted-foreground text-xs">
                {m['affiliates.coupons.discount_tip'](bounds)}
              </p>
            </div>

            <div className="bg-muted/50 rounded-lg border p-4 text-sm">
              {discountValid
                ? m['affiliates.coupon.discount']({ discount })
                : m['affiliates.coupons.discount_hint']()}
            </div>

            {formError ? (
              <p className="text-destructive text-sm">{formError}</p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                {m['affiliates.cancel']()}
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? '…' : m['affiliates.save']()}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}

export const Route = createFileRoute('/settings/affiliates/coupons')({
  component: () => (
    <FeatureGate feature="affiliates">
      <CouponsPage />
    </FeatureGate>
  ),
});
