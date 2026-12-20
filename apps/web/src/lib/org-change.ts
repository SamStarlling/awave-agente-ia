// Um id na URL pertence à organização anterior: ao trocar, volta à raiz da seção.
export function pathAfterOrgChange(
  previousOrgId: string | null,
  orgId: string | null,
  pathname: string
): string | null {
  if (!previousOrgId || !orgId || previousOrgId === orgId) return null;
  const root = `/${pathname.split("/")[1]}`;
  return root === pathname ? null : root;
}
