import type { AffiliateRewardRule } from '@/config/affiliates';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/**
 * The affiliate reward rule in words, shared by the public /affiliates page
 * and the affiliate dashboard. `commissionPercent` overrides the rule's
 * percent (an affiliate's own rate, cash_percent mode).
 */

function money(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat(getLocale(), {
      style: 'currency',
      currency,
      minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

/** "$5" / "¥30" / "$5 / ¥30" for a cash_fixed rule. */
function fixedAmount(rule: AffiliateRewardRule) {
  const parts: string[] = [];
  if (rule.fixedUsd > 0) parts.push(money(rule.fixedUsd, 'USD'));
  if (rule.fixedCny > 0) parts.push(money(rule.fixedCny, 'CNY'));
  return parts.join(' / ') || money(0, 'USD');
}

/** The reward per payment, short: "20%", "$5". */
export function rewardHeadline(
  rule: AffiliateRewardRule,
  commissionPercent?: number
) {
  if (rule.mode === 'cash_fixed') return fixedAmount(rule);
  return `${commissionPercent ?? rule.percent}%`;
}

/** Which of a buyer's payments earn: "first payment only", … */
export function rewardScopeText(rule: AffiliateRewardRule) {
  if (rule.scope === 'every') return m['affiliates.rule.scope_every']();
  if (rule.scope === 'first_n')
    return m['affiliates.rule.scope_first_n']({ times: rule.times });
  return m['affiliates.rule.scope_first']();
}

/** The whole rule in a sentence: "20% of each payment, first payment only". */
export function rewardSummary(
  rule: AffiliateRewardRule,
  commissionPercent?: number
) {
  const amount =
    rule.mode === 'cash_fixed'
      ? m['affiliates.rule.amount_per_payment']({ amount: fixedAmount(rule) })
      : m['affiliates.rule.amount_percent']({
          percent: commissionPercent ?? rule.percent,
        });
  return m['affiliates.rule.summary']({
    amount,
    scope: rewardScopeText(rule),
  });
}

/** Extra notes: the CNY fixed amount. */
export function rewardNote(rule: AffiliateRewardRule) {
  if (rule.mode === 'cash_fixed' && rule.fixedUsd > 0 && rule.fixedCny > 0)
    return m['affiliates.rule.fixed_currency_note']();
  return '';
}
