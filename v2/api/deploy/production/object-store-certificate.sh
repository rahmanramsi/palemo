#!/bin/sh
set -eu

SERVER_DIR=/tls/server
TRUST_DIR=/tls/trust
SEAWEEDFS_UID=1000
RENEW_WITHIN_SECONDS=7776000

umask 077
if ! [ -s "$SERVER_DIR/tls.key" ] ||
	! openssl x509 -in "$SERVER_DIR/tls.crt" -noout -checkend "$RENEW_WITHIN_SECONDS" >/dev/null 2>&1; then
	openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -sha256 -days 3650 \
		-subj "/CN=$OBJECT_STORE_HOST" \
		-addext "subjectAltName=DNS:$OBJECT_STORE_HOST,DNS:localhost" \
		-addext "basicConstraints=critical,CA:FALSE" \
		-addext "keyUsage=critical,digitalSignature" \
		-addext "extendedKeyUsage=serverAuth" \
		-keyout "$SERVER_DIR/tls.key.new" -out "$SERVER_DIR/tls.crt.new" 2>/dev/null
	chmod 0400 "$SERVER_DIR/tls.key.new"
	chmod 0444 "$SERVER_DIR/tls.crt.new"
	chown "$SEAWEEDFS_UID:$SEAWEEDFS_UID" "$SERVER_DIR/tls.key.new"
	mv -f "$SERVER_DIR/tls.key.new" "$SERVER_DIR/tls.key"
	mv -f "$SERVER_DIR/tls.crt.new" "$SERVER_DIR/tls.crt"
	echo "object-store-certificate: created"
else
	echo "object-store-certificate: unchanged"
fi

cp "$SERVER_DIR/tls.crt" "$TRUST_DIR/object-store.crt.new"
chmod 0444 "$TRUST_DIR/object-store.crt.new"
mv -f "$TRUST_DIR/object-store.crt.new" "$TRUST_DIR/object-store.crt"
chmod 0755 "$SERVER_DIR" "$TRUST_DIR"
