"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "@/lib/toast";
import { CreateRoleDialog } from "@/components/settings/create-role-dialog";
import { EditRoleDialog } from "@/components/settings/edit-role-dialog";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDeleteRole, useRoles, type RoleWithPermissions } from "@/hooks/use-roles";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";

export default function RolesPage() {
  const { t } = useI18n();
  const { data: roles, isLoading } = useRoles();
  const deleteRole = useDeleteRole();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleWithPermissions | null>(null);

  const onDelete = (role: RoleWithPermissions) => {
    if (!confirm(t("set.roles.deleteConfirm", { label: role.label }))) return;
    deleteRole.mutate(role.id, {
      onSuccess: () => toast.success(t("set.roles.deleted", { label: role.label })),
      onError: (err) =>
        toast.error(err instanceof ApiError ? err.message : t("set.roles.couldNotDelete")),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.subtitle")}</p>
      </div>

      <SettingsTabs />

      <Card className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-medium text-foreground">{t("set.roles.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("set.roles.help")}</p>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            {t("set.roles.createRole")}
          </Button>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : roles && roles.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("set.roles.role")}</TableHead>
                <TableHead>{t("set.roles.type")}</TableHead>
                <TableHead>{t("set.apiKeys.permissions")}</TableHead>
                <TableHead className="text-right">{t("set.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="font-medium text-foreground">
                    {role.label}
                    <div className="text-xs font-normal text-muted-foreground">{role.name}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={role.isSystem ? "secondary" : "outline"} className="font-normal">
                      {role.isSystem ? t("set.roles.seeded") : t("set.roles.custom")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {t("set.roles.granted", { count: role.permissions.length })}
                  </TableCell>
                  <TableCell className="text-right">
                    {role.isSystem ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditingRole(role)}>
                          {t("set.edit")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => onDelete(role)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <p className="text-sm font-medium text-foreground">{t("set.roles.emptyTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("set.roles.emptyHelp")}</p>
          </div>
        )}
      </Card>

      {createOpen ? <CreateRoleDialog onClose={() => setCreateOpen(false)} /> : null}
      {editingRole ? (
        <EditRoleDialog
          key={editingRole.id}
          role={editingRole}
          onClose={() => setEditingRole(null)}
        />
      ) : null}
    </div>
  );
}
