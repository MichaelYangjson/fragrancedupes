'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Check,
  Folder,
  Folders,
  Headphones,
  Infinity as InfinityIcon,
  Mail,
  Puzzle,
  Sparkles,
  Terminal,
  TicketPercent,
  X,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

import { useSession } from '@/core/auth/client';
import { useRouter } from '@/core/i18n/navigation';
import { percentOf } from '@/config/affiliates';
import { apiGet, apiPost } from '@/lib/api-client';
import { currentPathWithQuery } from '@/lib/redirect';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { usePublicConfig } from '@/hooks/use-public-config';
import {
  PaymentProviderModal,
  type PaymentProvider,
} from '@/components/payment-provider-modal';
import {
  PricingTable,
  type PricingGroup,
  type PricingPlan,
} from '@/components/pricing-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type AppliedCoupon = { code: string; discount_percent: number };
type ReferralCoupon = AppliedCoupon & { locked?: boolean };

/** Price after a percentage coupon, in minor units — the same math as checkout. */
function discountedCents(cents: number, percent: number): number | null {
  const off = percentOf(cents, percent);
  return off > 0 && off < cents ? cents - off : null;
}

function formatCents(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

const ALL_PROVIDERS: PaymentProvider[] = [
  'stripe',
  'creem',
  'paypal',
  'alipay',
  'wechat',
];

export function Pricing({ title }: { title?: string } = {}) {
  const router = useRouter();
  const { data: session } = useSession();

  const { data: configsData } = usePublicConfig();
  const configs = configsData ?? {};
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<PricingPlan | null>(null);
  const [loadingProvider, setLoadingProvider] =
    useState<PaymentProvider | null>(null);

  // ── Affiliate coupons (only while the program is on) ──
  const affiliatesEnabled = configs.affiliates_enabled === 'true';
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState('');
  // The buyer is entering a code to replace their inviter's (locked) coupon.
  const [replacingCoupon, setReplacingCoupon] = useState(false);

  const couponErrorText = (message?: string) =>
    message === 'Cannot use your own coupon'
      ? m['landing.pricing.coupon_own']()
      : message === 'Coupons apply to your first purchase only'
        ? m['landing.pricing.coupon_first_only']()
        : m['landing.pricing.coupon_invalid']();

  const validateCoupon = useMutation({
    mutationFn: (code: string) =>
      apiGet<AppliedCoupon>(
        `/api/affiliates/coupon?code=${encodeURIComponent(code)}`
      ),
    onSuccess: (data) => {
      setCoupon(data);
      setCouponError('');
      setReplacingCoupon(false);
    },
    onError: (e: Error) => {
      // While replacing the inviter's coupon, a bad code leaves it in place.
      if (!replacingCoupon) setCoupon(null);
      setCouponError(couponErrorText(e.message));
    },
  });

  // The coupon to prefill: the recorded inviter's (`locked` — checkout applies
  // it whenever no other code is sent) or a clicked invite link's (a prefill
  // the buyer may clear).
  const referralQuery = useQuery({
    queryKey: ['pricing-referral-coupon', session?.user?.id ?? null],
    queryFn: () =>
      apiGet<{ coupon: ReferralCoupon | null }>(
        '/api/affiliates/referral-coupon'
      ),
    enabled: affiliatesEnabled,
  });
  const referralCoupon = referralQuery.data?.coupon ?? null;
  const referralLocked = referralCoupon?.locked === true;
  const isLockedReferralApplied =
    referralLocked && !!coupon && coupon.code === referralCoupon?.code;

  // A locked coupon fills in whenever no other code is applied, so the page
  // never shows a price different from the one checkout will charge. An
  // unlocked one is applied once; clearing or replacing it sticks.
  const prefilledCode = useRef<string | null>(null);
  useEffect(() => {
    if (!referralCoupon) return;
    if (referralLocked) {
      if (coupon) return;
    } else {
      if (prefilledCode.current === referralCoupon.code) return;
      prefilledCode.current = referralCoupon.code;
      if (coupon) return;
    }
    setCouponOpen(true);
    setCouponInput(referralCoupon.code);
    setCoupon({
      code: referralCoupon.code,
      discount_percent: referralCoupon.discount_percent,
    });
    setCouponError('');
  }, [referralCoupon, referralLocked, coupon]);

  // Re-apply a coupon handed back through ?coupon= after sign-in.
  const restoredCoupon = useRef(false);
  useEffect(() => {
    if (!affiliatesEnabled || restoredCoupon.current) return;
    restoredCoupon.current = true;
    const code = new URLSearchParams(window.location.search).get('coupon');
    if (!code) return;
    setCouponOpen(true);
    setCouponInput(code.toUpperCase());
    validateCoupon.mutate(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [affiliatesEnabled]);

  function clearCoupon() {
    setCoupon(null);
    setCouponInput('');
    setCouponError('');
  }

  const activeCoupon = affiliatesEnabled ? coupon : null;
  // The inviter's coupon is applied by checkout itself; send only a code the
  // buyer chose, so an unrelated provider error can't come from it.
  const couponCodeToSend =
    activeCoupon && !isLockedReferralApplied ? activeCoupon.code : undefined;

  const enabledProviders = useMemo<PaymentProvider[]>(
    () => ALL_PROVIDERS.filter((p) => configs[`${p}_enabled`] === 'true'),
    [configs]
  );

  const starterFeatures = [
    { icon: Folder, label: m['landing.pricing.feature_1_project']() },
    { icon: Sparkles, label: m['landing.pricing.feature_5k_credits']() },
    { icon: Mail, label: m['landing.pricing.feature_email_support']() },
  ];
  const proFeatures = [
    { icon: Folders, label: m['landing.pricing.feature_unlimited_projects']() },
    { icon: Sparkles, label: m['landing.pricing.feature_50k_credits']() },
    { icon: Zap, label: m['landing.pricing.feature_priority_support']() },
    { icon: Terminal, label: m['landing.pricing.feature_api_access']() },
  ];
  const enterpriseFeatures = [
    { icon: Check, label: m['landing.pricing.feature_everything_pro']() },
    {
      icon: InfinityIcon,
      label: m['landing.pricing.feature_unlimited_credits'](),
    },
    {
      icon: Headphones,
      label: m['landing.pricing.feature_dedicated_support'](),
    },
    { icon: Puzzle, label: m['landing.pricing.feature_custom_integrations']() },
  ];

  const groups: PricingGroup[] = [
    {
      key: 'monthly',
      label: m['landing.pricing.monthly'](),
      plans: [
        {
          id: 'starter-monthly',
          name: m['landing.pricing.starter'](),
          description: m['landing.pricing.starter_desc'](),
          price: '$9',
          interval: 'mo',
          features: starterFeatures,
          productId: 'starter_monthly',
          priceInCents: 900,
          currency: 'usd',
          credits: 5000,
          plan: { name: 'Starter', interval: 'month', intervalCount: 1 },
        },
        {
          id: 'pro-monthly',
          name: m['landing.pricing.pro'](),
          description: m['landing.pricing.pro_desc'](),
          price: '$29',
          interval: 'mo',
          featured: true,
          badge: m['landing.pricing.popular'](),
          features: proFeatures,
          productId: 'pro_monthly',
          priceInCents: 2900,
          currency: 'usd',
          credits: 50000,
          plan: { name: 'Pro', interval: 'month', intervalCount: 1 },
        },
        {
          id: 'enterprise-monthly',
          name: m['landing.pricing.enterprise'](),
          description: m['landing.pricing.enterprise_desc'](),
          price: '$99',
          interval: 'mo',
          features: enterpriseFeatures,
          productId: 'enterprise_monthly',
          priceInCents: 9900,
          currency: 'usd',
          credits: 500000,
          plan: { name: 'Enterprise', interval: 'month', intervalCount: 1 },
        },
      ],
    },
    {
      key: 'yearly',
      label: m['landing.pricing.yearly'](),
      plans: [
        {
          id: 'starter-yearly',
          name: m['landing.pricing.starter'](),
          description: m['landing.pricing.starter_desc'](),
          price: '$86',
          originalPrice: '$108',
          interval: 'yr',
          features: starterFeatures,
          productId: 'starter_yearly',
          priceInCents: 8600,
          currency: 'usd',
          credits: 60000,
          plan: { name: 'Starter', interval: 'year', intervalCount: 1 },
        },
        {
          id: 'pro-yearly',
          name: m['landing.pricing.pro'](),
          description: m['landing.pricing.pro_desc'](),
          price: '$278',
          originalPrice: '$348',
          interval: 'yr',
          featured: true,
          badge: m['landing.pricing.popular'](),
          features: proFeatures,
          productId: 'pro_yearly',
          priceInCents: 27800,
          currency: 'usd',
          credits: 600000,
          plan: { name: 'Pro', interval: 'year', intervalCount: 1 },
        },
        {
          id: 'enterprise-yearly',
          name: m['landing.pricing.enterprise'](),
          description: m['landing.pricing.enterprise_desc'](),
          price: '$950',
          originalPrice: '$1,188',
          interval: 'yr',
          features: enterpriseFeatures,
          productId: 'enterprise_yearly',
          priceInCents: 95000,
          currency: 'usd',
          credits: 6000000,
          plan: { name: 'Enterprise', interval: 'year', intervalCount: 1 },
        },
      ],
    },
    {
      key: 'lifetime',
      label: m['landing.pricing.lifetime'](),
      plans: [
        {
          id: 'starter-lifetime',
          name: m['landing.pricing.starter'](),
          description: m['landing.pricing.starter_desc'](),
          price: '$149',
          features: starterFeatures,
          productId: 'starter_lifetime',
          priceInCents: 14900,
          currency: 'usd',
          credits: 100000,
          buttonText: m['landing.pricing.buy_lifetime'](),
        },
        {
          id: 'pro-lifetime',
          name: m['landing.pricing.pro'](),
          description: m['landing.pricing.pro_desc'](),
          price: '$499',
          features: proFeatures,
          featured: true,
          badge: m['landing.pricing.best_value'](),
          productId: 'pro_lifetime',
          priceInCents: 49900,
          currency: 'usd',
          credits: 1000000,
          buttonText: m['landing.pricing.buy_lifetime'](),
        },
        {
          id: 'enterprise-lifetime',
          name: m['landing.pricing.enterprise'](),
          description: m['landing.pricing.enterprise_desc'](),
          price: '$1,999',
          features: enterpriseFeatures,
          productId: 'enterprise_lifetime',
          priceInCents: 199900,
          currency: 'usd',
          credits: 10000000,
          buttonText: m['landing.pricing.buy_lifetime'](),
        },
      ],
    },
  ];

  const displayGroups: PricingGroup[] = activeCoupon
    ? groups.map((group) => ({
        ...group,
        plans: group.plans.map((plan) => {
          // Coupons apply to one-time purchases only (see checkout).
          const cents =
            plan.priceInCents && !plan.plan
              ? discountedCents(
                  plan.priceInCents,
                  activeCoupon.discount_percent
                )
              : null;
          return cents === null
            ? plan
            : {
                ...plan,
                discountedPrice: formatCents(cents, plan.currency),
              };
        }),
      }))
    : groups;

  const checkoutMutation = useMutation({
    mutationFn: ({
      plan,
      provider,
    }: {
      plan: PricingPlan;
      provider: PaymentProvider;
    }) =>
      apiPost<{ checkout_url?: string }>('/api/payment/checkout', {
        product_id: plan.productId,
        product_name: plan.productName || plan.name,
        plan_name: plan.plan?.name || plan.name,
        price: plan.priceInCents,
        currency: plan.currency || 'usd',
        type: plan.plan ? 'subscription' : 'one-time',
        description: plan.name,
        plan: plan.plan,
        credits: plan.credits,
        credits_valid_days: plan.creditsValidDays,
        payment_provider: provider,
        coupon_code: plan.plan ? undefined : couponCodeToSend,
        // Land on the order list so the user sees the payment they just made.
        redirect: '/settings/payments',
        locale: getLocale(),
      }),
    onSuccess: (data) => {
      if (!data?.checkout_url) {
        toast.error('Checkout failed');
        setLoadingProvider(null);
        return;
      }
      window.location.href = data.checkout_url;
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Checkout failed');
      setLoadingProvider(null);
    },
  });

  function startCheckout(plan: PricingPlan, provider: PaymentProvider) {
    setLoadingProvider(provider);
    checkoutMutation.mutate({ plan, provider });
  }

  async function handleCheckout(plan: PricingPlan) {
    if (!session?.user) {
      // Come back with the chosen coupon re-applied.
      const back = new URL(currentPathWithQuery('/pricing'), 'http://local');
      if (couponCodeToSend) back.searchParams.set('coupon', couponCodeToSend);
      const callbackUrl = encodeURIComponent(back.pathname + back.search);
      router.push(`/sign-in?callbackUrl=${callbackUrl}`);
      return;
    }

    const selectEnabled = configs.select_payment_enabled === 'true';
    const defaultProvider = (configs.default_payment_provider ||
      enabledProviders[0] ||
      'stripe') as PaymentProvider;

    if (selectEnabled && enabledProviders.length > 1) {
      setPendingPlan(plan);
      setModalOpen(true);
      return;
    }

    await startCheckout(plan, defaultProvider);
  }

  function handleProviderSelect(provider: PaymentProvider) {
    if (!pendingPlan) return;
    startCheckout(pendingPlan, provider);
  }

  return (
    <section
      id="pricing"
      className="border-border border-t px-4 py-24 sm:py-32"
    >
      <div className="mx-auto max-w-5xl">
        <div className="mb-20 text-center">
          <h2 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
            {title ?? m['landing.pricing.title']()}
          </h2>
          <p className="text-muted-foreground mt-5">
            {m['landing.pricing.description']()}
          </p>
        </div>
        {affiliatesEnabled && (
          <div className="mb-10 flex flex-col items-center gap-2 text-sm">
            {(couponOpen && !coupon) || replacingCoupon ? (
              <div className="w-full max-w-xs space-y-2">
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const code = couponInput.trim();
                    if (code) validateCoupon.mutate(code);
                  }}
                >
                  <Input
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      setCouponError('');
                    }}
                    placeholder={m['landing.pricing.coupon_placeholder']()}
                    aria-label={m['landing.pricing.coupon_placeholder']()}
                    className="h-9 uppercase"
                    autoFocus
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    className="h-9 shrink-0"
                    disabled={validateCoupon.isPending || !couponInput.trim()}
                  >
                    {validateCoupon.isPending
                      ? m['landing.pricing.coupon_applying']()
                      : m['landing.pricing.coupon_apply']()}
                  </Button>
                </form>
                {couponError && (
                  <p className="text-destructive text-xs">{couponError}</p>
                )}
                {replacingCoupon && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplacingCoupon(false);
                      setCouponError('');
                    }}
                    className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
                  >
                    {m['landing.pricing.coupon_replace_cancel']()}
                  </button>
                )}
              </div>
            ) : null}

            {coupon && !replacingCoupon && (
              <div className="text-primary flex items-center gap-1.5">
                <TicketPercent className="size-4" />
                <span>
                  {m['landing.pricing.coupon_applied']({
                    code: coupon.code,
                    percent: coupon.discount_percent,
                  })}
                </span>
                {isLockedReferralApplied ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReplacingCoupon(true);
                      setCouponInput('');
                      setCouponError('');
                    }}
                    className="text-muted-foreground hover:text-foreground ml-1 underline-offset-2 hover:underline"
                  >
                    {m['landing.pricing.coupon_replace']()}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={clearCoupon}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={m['landing.pricing.coupon_remove']()}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            )}
            {coupon && !replacingCoupon && (
              <p className="text-muted-foreground text-xs">
                {m['landing.pricing.coupon_scope_note']()}
              </p>
            )}

            {!couponOpen && !coupon && (
              <button
                type="button"
                onClick={() => setCouponOpen(true)}
                className="text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
              >
                {m['landing.pricing.coupon_toggle']()}
              </button>
            )}
          </div>
        )}
        <PricingTable groups={displayGroups} onCheckout={handleCheckout} />
      </div>

      <PaymentProviderModal
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) {
            setPendingPlan(null);
            setLoadingProvider(null);
          }
        }}
        providers={enabledProviders.length ? enabledProviders : ['stripe']}
        loadingProvider={loadingProvider}
        onSelect={handleProviderSelect}
        planName={pendingPlan?.name}
        price={pendingPlan?.discountedPrice ?? pendingPlan?.price}
      />
    </section>
  );
}
