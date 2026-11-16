import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ExternalLink } from 'lucide-react';

import { isNewerVersion } from '@/config/template';
import { apiGet } from '@/lib/api-client';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

type TemplateUpdates = {
  template: string;
  current: string;
  changelogUrl: string;
  items: { version: string; title: string; date: string; url: string }[];
  error: boolean;
};

export const Route = createFileRoute('/admin/updates')({
  component: TemplateUpdatesPage,
});

function TemplateUpdatesPage() {
  const locale = getLocale();
  const query = useQuery({
    queryKey: ['admin-template-updates', locale],
    queryFn: () =>
      apiGet<TemplateUpdates>(
        `/api/admin/template-updates?locale=${encodeURIComponent(locale)}`
      ),
    staleTime: 10 * 60_000,
  });
  const data = query.data;
  const newer = data
    ? data.items.filter((i) => isNewerVersion(i.version, data.current)).length
    : 0;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{m['admin.updates.title']()}</h1>
          <p className="text-muted-foreground">
            {m['admin.updates.description']()}
          </p>
        </div>
        {data && (
          <a
            href={data.changelogUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
          >
            {m['admin.updates.view_all']()}
            <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>

      {data && (
        <p className="text-sm">
          {m['admin.updates.current']({ version: data.current })}
          {newer > 0 && (
            <span className="text-muted-foreground">
              {' · '}
              {m['admin.updates.behind']({ count: newer })}
            </span>
          )}
        </p>
      )}

      <Card className="py-0">
        <CardContent className="divide-border divide-y px-0">
          {query.isPending &&
            Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="px-6 py-4">
                <Skeleton className="h-5 w-2/3" />
              </div>
            ))}
          {(query.isError || data?.error) && (
            <p className="text-muted-foreground px-6 py-8 text-center text-sm">
              {m['admin.updates.unavailable']()}
            </p>
          )}
          {data && !data.error && data.items.length === 0 && (
            <p className="text-muted-foreground px-6 py-8 text-center text-sm">
              {m['admin.updates.empty']()}
            </p>
          )}
          {data?.items.map((item) => {
            const isNew = isNewerVersion(item.version, data.current);
            const isCurrent = item.version === data.current;
            return (
              <a
                key={item.version}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:bg-muted/50 group flex items-center gap-4 px-6 py-4 transition-colors"
              >
                <span className="w-16 shrink-0 font-mono text-sm font-semibold">
                  v{item.version}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {item.title}
                </span>
                {isNew && <Badge>{m['admin.updates.new']()}</Badge>}
                {isCurrent && (
                  <Badge variant="secondary">
                    {m['admin.updates.installed']()}
                  </Badge>
                )}
                <time className="text-muted-foreground hidden shrink-0 text-sm sm:block">
                  {item.date}
                </time>
                <ExternalLink className="text-muted-foreground size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
              </a>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
