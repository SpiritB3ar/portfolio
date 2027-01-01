"use client";

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Share2, Globe } from 'lucide-react';
import { fetchJSON } from '@/lib/request-util';
import DataTable from '@/components/admin/DataTable';
import { SocialLinkType } from '@/types/portfolio';
import { iconMap } from '@/components/about/SocialLink';
import SocialLinkForm from '@/components/admin/forms/SocialLinkForm';
import PageHeader from '@/components/admin/AdminPageHeader';

type SocialLinkRow = SocialLinkType & { id: string };

const fetchSocialLinks = async (): Promise<SocialLinkRow[]> => {
  const data = await fetchJSON<SocialLinkRow[]>("/api/user-social-links");
  return data ?? [];
};

const socialLinkColumns: ColumnDef<SocialLinkRow, any>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'link', header: 'Link' },
  {
    accessorKey: 'icon',
    header: 'Icon',
    cell: ({ getValue }) => {
      const key = getValue() as string;
      const Icon = iconMap[key] || Globe;
      return (
        <span className="inline-flex items-center gap-2">
          <Icon size={16} />
          {key}
        </span>
      );
    },
  },
];

const SocialLinksAdmin = () => {
  const { isPending, isError, error, data: links, refetch } = useQuery({
    queryKey: ['social-links'],
    queryFn: fetchSocialLinks,
  });

  return (
    <div className="space-y-6">
      <PageHeader icon={Share2} title="Social Links" description="Manage footer and contact social links (only listed icons render publicly)" />
      <DataTable<SocialLinkRow>
        entityName="Social Link"
        data={links ?? []}
        columns={socialLinkColumns}
        apiEndpoint="/api/user-social-links"
        FormComponent={SocialLinkForm}
        onDataUpdate={refetch}
        loading={isPending}
        error={isError ? error : null}
      />
    </div>
  );
};

export default SocialLinksAdmin;
