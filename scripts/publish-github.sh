#!/usr/bin/env bash
# 仅向指定的空仓库推送首个版本。已有任何分支、标签或文件时停止。
set -euo pipefail
cd "$(dirname "$0")/.."
url="https://github.com/ai4tune/neixun.git"
if ! refs=$(git ls-remote "$url"); then
  echo '无法读取 ai4tune/neixun。请先在本机用有该仓库权限的账号登录 GitHub。'
  exit 1
fi
if [[ -n "$refs" ]]; then
  echo '目标仓库已有内容，已停止。请先检查现有文件，在独立分支中合并需要的内容。'
  exit 1
fi
echo '将向空仓库 https://github.com/ai4tune/neixun 推送杏仁课堂源码，分支为 main。'
read -r -p '确认仓库和可见范围后，输入 yes 继续：' answer
[[ "$answer" == yes ]] || exit 0
source_dir="$PWD"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git init -q -b main "$tmp"
for path in .gitignore .gitattributes README.md vercel.json public scripts tests; do
  cp -R "$source_dir/$path" "$tmp/"
done
cd "$tmp"
git add .gitignore .gitattributes README.md vercel.json public scripts tests
git commit -qm 'Add reusable classroom exercises and local notes'
git push "$url" HEAD:refs/heads/main
expected=$(git rev-parse HEAD)
actual=$(git ls-remote "$url" refs/heads/main | cut -f1)
[[ "$expected" == "$actual" ]] || { echo '推送后远端版本有变化，请查看仓库。'; exit 1; }
echo "已核对远端提交 https://github.com/ai4tune/neixun/commit/$expected"
