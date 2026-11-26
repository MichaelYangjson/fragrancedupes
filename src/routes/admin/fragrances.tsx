import { useState } from 'react';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { toast } from 'sonner';

import { apiGet, apiPost } from '@/lib/api-client';
import { searchFragrances } from '@/lib/fragrance-catalog';
import {
  fragranceCategoryFields,
  fragranceProductFields,
  type AdminFragrance,
  type FragranceAdminChange,
  type FragranceCategory,
} from '@/lib/fragrance-fields';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { DataTable, type Column } from '@/components/data-table';
import { TextField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const endpoint = '/api/admin/fragrances';
const queryKey = ['admin-fragrances'];
const pageSize = 20;

export const Route = createFileRoute('/admin/fragrances')({
  component: FragranceAdmin,
});

type Editor =
  | { kind: 'product'; product?: AdminFragrance }
  | { kind: 'category'; category?: FragranceCategory };

function FragranceAdmin() {
  const [tab, setTab] = useState<'product' | 'category'>('product');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const catalog = useQuery({
    queryKey,
    queryFn: () =>
      apiGet<{ products: AdminFragrance[]; categories: FragranceCategory[] }>(
        endpoint
      ),
  });
  const mutation = useMutation({
    mutationFn: (change: FragranceAdminChange) => apiPost(endpoint, change),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      toast.success(m['fragrance_admin.saved']());
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const products = catalog.data?.products ?? [];
  const categories = catalog.data?.categories ?? [];
  const filtered = searchFragrances(products, search);
  const isChinese = getLocale() === 'zh';
  const categoryLabel = (category: FragranceCategory) =>
    isChinese ? category.labelZh : category.label;
  const columns: Column<AdminFragrance>[] = [
    {
      header: m['fragrance_admin.original'](),
      cell: ({ name, house }) => (
        <div>
          <strong>{name}</strong>
          <div className="text-muted-foreground text-xs">{house}</div>
        </div>
      ),
    },
    { header: m['fragrance.alternative'](), cell: (row) => row.alternative },
    {
      header: m['fragrance.categories'](),
      cell: (product) => {
        const category = categories.find(
          ({ slug }) => slug === product.category
        );
        return category ? categoryLabel(category) : product.category;
      },
    },
    {
      header: m['fragrance_admin.status'](),
      cell: ({ published }) =>
        published ? m['fragrance_admin.live']() : m['fragrance_admin.draft'](),
    },
    {
      header: m['fragrance_admin.actions'](),
      cell: (product) => (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditor({ kind: 'product', product })}
          >
            {m['fragrance_admin.edit']()}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate({
                action: 'publish',
                slug: product.slug,
                published: !product.published,
              })
            }
          >
            {product.published
              ? m['fragrance_admin.unpublish']()
              : m['fragrance_admin.publish']()}
          </Button>
        </div>
      ),
    },
  ];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">
          {m['fragrance_admin.title']()}
        </h1>
        <p className="text-muted-foreground">{m['fragrance_admin.intro']()}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={tab === 'product' ? 'default' : 'outline'}
          onClick={() => {
            setTab('product');
            setEditor(null);
          }}
        >
          {m['fragrance_admin.products']()}
        </Button>
        <Button
          variant={tab === 'category' ? 'default' : 'outline'}
          onClick={() => {
            setTab('category');
            setEditor(null);
          }}
        >
          {m['fragrance.categories']()}
        </Button>
      </div>
      {catalog.isPending && <p role="status">{m['common.table.loading']()}</p>}
      {catalog.isError && <p role="alert">{catalog.error.message}</p>}
      {catalog.isSuccess && (
        <>
          <Button
            disabled={tab === 'product' && !categories.length}
            onClick={() => setEditor({ kind: tab })}
          >
            {tab === 'product'
              ? m['fragrance_admin.add_product']()
              : m['fragrance_admin.add_category']()}
          </Button>
          {editor && (
            <CatalogEditor
              key={
                editor.kind === 'product'
                  ? (editor.product?.slug ?? 'new-product')
                  : (editor.category?.slug ?? 'new-category')
              }
              editor={editor}
              categories={categories}
              onCancel={() => setEditor(null)}
              onSave={async (change) => {
                await mutation.mutateAsync(change);
                setEditor(null);
              }}
            />
          )}
          {tab === 'product' ? (
            <>
              <Input
                className="max-w-sm"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                aria-label={m['fragrance.search_label']()}
                placeholder={m['fragrance.search_label']()}
              />
              <DataTable
                columns={columns}
                data={filtered.slice((page - 1) * pageSize, page * pageSize)}
                loading={catalog.isFetching}
                page={page}
                pageSize={pageSize}
                total={filtered.length}
                onPageChange={setPage}
                rowKey={({ slug }) => slug}
              />
            </>
          ) : (
            <DataTable<FragranceCategory>
              columns={[
                {
                  header: m['fragrance_admin.slug'](),
                  cell: (row) => row.slug,
                },
                {
                  header: m['fragrance_admin.label'](),
                  cell: (row) => row.label,
                },
                {
                  header: m['fragrance_admin.label_zh'](),
                  cell: (row) => row.labelZh,
                },
                {
                  header: m['fragrance_admin.sort'](),
                  cell: (row) => row.sort,
                },
                {
                  header: m['fragrance_admin.actions'](),
                  cell: (category: FragranceCategory) => (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditor({ kind: 'category', category })}
                    >
                      {m['fragrance_admin.edit']()}
                    </Button>
                  ),
                },
              ]}
              data={categories}
              loading={catalog.isFetching}
              total={categories.length}
              page={1}
              pageSize={Math.max(1, categories.length)}
              onPageChange={() => {}}
              rowKey={({ slug }) => slug}
            />
          )}
        </>
      )}
    </div>
  );
}

const productLabels = {
  name: m['fragrance_admin.original'],
  house: m['fragrance_admin.house'],
  alternative: m['fragrance.alternative'],
  notes: m['fragrance_admin.notes'],
  notesZh: m['fragrance_admin.notes_zh'],
  description: m['fragrance_admin.description'],
  descriptionZh: m['fragrance_admin.description_zh'],
  url: m['fragrance_admin.url'],
  image: m['fragrance_admin.image'],
};
const fieldLabels = {
  slug: m['fragrance_admin.slug'],
  sort: m['fragrance_admin.sort'],
  label: m['fragrance_admin.label'],
  labelZh: m['fragrance_admin.label_zh'],
  ...productLabels,
};

function CatalogEditor({
  editor,
  categories,
  onSave,
  onCancel,
}: {
  editor: Editor;
  categories: FragranceCategory[];
  onSave: (change: FragranceAdminChange) => Promise<void>;
  onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const product = editor.kind === 'product' ? editor.product : undefined;
  const category = editor.kind === 'category' ? editor.category : undefined;
  const isEditing = !!(product ?? category);
  const form = useForm({
    defaultValues: {
      slug: product?.slug ?? category?.slug ?? '',
      sort: String(product?.sort ?? category?.sort ?? 100),
      label: category?.label ?? '',
      labelZh: category?.labelZh ?? '',
      name: product?.name ?? '',
      house: product?.house ?? '',
      alternative: product?.alternative ?? '',
      category: product?.category ?? categories[0]?.slug ?? '',
      notes: product?.notes.join(', ') ?? '',
      notesZh: product?.notesZh.join('，') ?? '',
      description: product?.description ?? '',
      descriptionZh: product?.descriptionZh ?? '',
      url: product?.url ?? '',
      image: product?.image ?? '',
    },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        const input = { ...value, sort: Number(value.sort) };
        if (editor.kind === 'category') {
          await onSave({
            action: isEditing ? 'edit-category' : 'create-category',
            values: fragranceCategoryFields.parse(input),
          });
        } else {
          const split = (text: string) =>
            text
              .split(/[,，]/)
              .map((note) => note.trim())
              .filter(Boolean);
          await onSave({
            action: isEditing ? 'edit-product' : 'create-product',
            values: fragranceProductFields.parse({
              ...input,
              notes: split(input.notes),
              notesZh: split(input.notesZh),
            }),
          });
        }
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : m['fragrance_admin.invalid']()
        );
      }
    },
  });
  const fields =
    editor.kind === 'category'
      ? (['slug', 'label', 'labelZh', 'sort'] as const)
      : ([
          'slug',
          ...Object.keys(productLabels),
          'sort',
        ] as (keyof typeof fieldLabels)[]);
  return (
    <form
      className="bg-card grid max-w-3xl gap-4 rounded-lg border p-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <h2 className="text-lg font-semibold sm:col-span-2">
        {isEditing
          ? m['fragrance_admin.edit']()
          : editor.kind === 'product'
            ? m['fragrance_admin.add_product']()
            : m['fragrance_admin.add_category']()}
      </h2>
      {fields.map((key) => (
        <form.Field key={key} name={key}>
          {(field) => (
            <TextField
              field={field}
              label={fieldLabels[key]()}
              type={key === 'sort' ? 'number' : 'text'}
              required
              disabled={key === 'slug' && isEditing}
            />
          )}
        </form.Field>
      ))}
      {editor.kind === 'product' && (
        <form.Field name="category">
          {(field) => (
            <label className="grid gap-2 text-sm font-medium">
              {m['fragrance.categories']()}
              <select
                className="bg-background rounded-md border px-3 py-2"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              >
                {categories.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {getLocale() === 'zh' ? item.labelZh : item.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </form.Field>
      )}
      {error && (
        <p
          role="alert"
          className="text-destructive text-sm break-words sm:col-span-2"
        >
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <Button type="submit" disabled={pending}>
              {m['fragrance_admin.save']()}
            </Button>
          )}
        </form.Subscribe>
        <Button type="button" variant="outline" onClick={onCancel}>
          {m['fragrance_admin.cancel']()}
        </Button>
      </div>
    </form>
  );
}
