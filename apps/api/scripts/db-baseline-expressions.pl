my @c = map { "(old.$_ IS DISTINCT FROM new.$_)" } qw(tenant_role deactivated_at identity_status app_access_status);
my $chain = "((($c[0] OR $c[1]) OR $c[2]) OR $c[3])";
my $row = '((old.tenant_role, old.deactivated_at, old.identity_status, old.app_access_status) IS DISTINCT FROM (new.tenant_role, new.deactivated_at, new.identity_status, new.app_access_status))';
while (<STDIN>) {
  s/\(\((?<a>(?:[a-z_."]+)?(?<p>\((?:[^()]++|(?&p))*\))?) >= (?<lo>[^()\s]+|\([^()]*\)(?:::\w+)?)\) AND \(\k<a> <= (?<hi>[^()\s]+|\([^()]*\)(?:::\w+)?)\)\)/($+{a} BETWEEN $+{lo} AND $+{hi})/g;
  s/\Q$chain\E/$row/;
  print;
}
