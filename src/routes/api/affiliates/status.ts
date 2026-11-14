import { createFileRoute } from '@tanstack/react-router';
import { userFeatureEnabled } from '@/server/user-features';

import { getAuth } from '@/core/auth';
import {
  findAffiliateUserByUserId,
  isAffiliateApproved,
} from '@/modules/affiliates/service';
import { respData } from '@/lib/resp';

// Public: whether the program is on and the viewer's membership, for the
// /affiliates page call to action. Signed-out visitors get status null.
async function GET({ request }: { request: Request }) {
  try {
    const enabled = await userFeatureEnabled('affiliates_enabled');
    if (!enabled) return respData({ enabled, isMember: false, status: null });
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session?.user)
      return respData({ enabled, isMember: false, status: null });
    const affiliate = await findAffiliateUserByUserId(session.user.id);
    return respData({
      enabled,
      isMember: isAffiliateApproved(affiliate),
      status: affiliate?.status ?? null,
    });
  } catch {
    return respData({ enabled: false, isMember: false, status: null });
  }
}

export const Route = createFileRoute('/api/affiliates/status')({
  server: { handlers: { GET } },
});
