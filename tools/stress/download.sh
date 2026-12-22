#!/bin/sh
# Downloads the public email samples the stress test uses into DIR (default
# ../stress-data, outside the repo). These files hold real people's names and
# addresses: keep them out of git, and never turn them into tests as they are.
set -eu
DIR=${1:-../stress-data}
mkdir -p "$DIR/repos" "$DIR/mbox"
for r in mailgun/talon jstedfast/MimeKit zapier/email-reply-parser; do
    d="$DIR/repos/$(echo "$r" | tr / _)"
    [ -d "$d" ] || git clone -q --depth 1 "https://github.com/$r.git" "$d"
done
# Python mailing lists keep HTML in their mbox exports. One request per list and period.
get() { # list start end name
    out="$DIR/mbox/$4.mbox.gz"
    [ -s "$out" ] || curl -sSf -o "$out" "https://mail.python.org/archives/list/$1@python.org/export/$1@python.org-$4.mbox.gz?start=$2&end=$3"
}
for m in 01 02 03 04 05 06; do get python-dev "2022-$m-01" "2022-$(printf %02d $((${m#0} + 1)))-01" "python-dev-2022-$m"; done
get numpy-discussion 2021-01-01 2022-01-01 numpy-discussion-2021
get numpy-discussion 2022-01-01 2023-01-01 numpy-discussion-2022
get scipy-dev 2021-01-01 2022-01-01 scipy-dev-2021
get distutils-sig 2020-01-01 2021-01-01 distutils-sig-2020
get typing-sig 2021-01-01 2022-01-01 typing-sig-2021
echo "Saved in $DIR"
