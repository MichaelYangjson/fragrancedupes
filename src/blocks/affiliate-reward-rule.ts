import type { AffiliateRewardRule } from '@/config/affiliates';
import { m } from '@/paraglide/messages.js';

/**
 * The affiliate reward rule in words, shared by the public /affiliates page
 * and the affiliate dashboard. `commissionPercent` overrides the rule's
 * percent (an affiliate's own rate).
 */

/** The reward, short: "20%". */
export function rewardHeadline(
  rule: AffiliateRewardRule,
  commissionPercent?: number
) {
  return `${commissionPercent ?? rule.percent}%`;
}

/** Which payments earn: the buyer's first one only. */
export function rewardScopeText() {
  return m['affiliates.rule.scope_first']();
}

/** The whole rule in a sentence: "20% of the payment, first payment only". */
export function rewardSummary(
  rule: AffiliateRewardRule,
  commissionPercent?: number
) {
  return m['affiliates.rule.summary']({
    amount: m['affiliates.rule.amount_percent']({
      percent: commissionPercent ?? rule.percent,
    }),
    scope: rewardScopeText(),
  });
}
