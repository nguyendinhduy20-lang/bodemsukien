#!/usr/bin/env bash
set -euo pipefail

# One-command helper to generate a permanent Android Release Keystore,
# upload the 4 signing secrets directly to GitHub Secrets (via `gh`),
# and print the exact SHA-1 fingerprint for Firebase Console.

KEY_ALIAS="moc-release"
REPO_ARG="${1:-}"

if ! command -v keytool >/dev/null 2>&1; then
  echo "Lỗi: Không tìm thấy 'keytool' (Java JDK). Hãy chạy script này trong Google Cloud Shell (https://shell.cloud.google.com) hoặc cài OpenJDK 21." >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "Lỗi: Không tìm thấy 'openssl'." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

KEYSTORE_FILE="${TMP_DIR}/moc-release.keystore"
KEYSTORE_PASS="$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 24)"

echo "==> Đang tạo Android Release Keystore (RSA 2048-bit, hiệu lực 10.000 ngày)..."
keytool -genkeypair \
  -keystore "${KEYSTORE_FILE}" \
  -storetype PKCS12 \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -alias "${KEY_ALIAS}" \
  -dname "CN=Moc Countdown, OU=Mobile, O=Moc, L=HCMC, ST=HCMC, C=VN" \
  -storepass "${KEYSTORE_PASS}" \
  -keypass "${KEYSTORE_PASS}" >/dev/null 2>&1

SHA1="$(keytool -list -v -keystore "${KEYSTORE_FILE}" -storepass "${KEYSTORE_PASS}" -alias "${KEY_ALIAS}" | grep -i "SHA1:" | head -n 1 | sed 's/.*SHA1:[[:space:]]*//')"
SHA256="$(keytool -list -v -keystore "${KEYSTORE_FILE}" -storepass "${KEYSTORE_PASS}" -alias "${KEY_ALIAS}" | grep -i "SHA256:" | head -n 1 | sed 's/.*SHA256:[[:space:]]*//')"
KEYSTORE_B64="$(base64 < "${KEYSTORE_FILE}" | tr -d '\r\n')"

UPLOADED_TO_GH="false"
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  GH_REPO_FLAG=()
  if [ -n "${REPO_ARG}" ]; then
    GH_REPO_FLAG=(-R "${REPO_ARG}")
  fi
  echo "==> Đang tự động lưu 4 GitHub Actions Secrets..."
  printf '%s' "${KEYSTORE_B64}" | gh secret set ANDROID_KEYSTORE_BASE64 "${GH_REPO_FLAG[@]}"
  printf '%s' "${KEYSTORE_PASS}" | gh secret set ANDROID_KEYSTORE_PASSWORD "${GH_REPO_FLAG[@]}"
  printf '%s' "${KEY_ALIAS}" | gh secret set ANDROID_KEY_ALIAS "${GH_REPO_FLAG[@]}"
  printf '%s' "${KEYSTORE_PASS}" | gh secret set ANDROID_KEY_PASSWORD "${GH_REPO_FLAG[@]}"
  UPLOADED_TO_GH="true"
  echo "==> Đã lưu thành công cả 4 secret ký APK lên GitHub!"
else
  echo ""
  echo "Chưa đăng nhập GitHub CLI ('gh'). Bạn có thể chạy 'gh auth login' rồi chạy lại script này,"
  echo "hoặc tạo thủ công 4 secret sau trong GitHub Repo -> Settings -> Secrets and variables -> Actions:"
  echo "  ANDROID_KEY_ALIAS        = ${KEY_ALIAS}"
  echo "  ANDROID_KEYSTORE_PASSWORD = ${KEYSTORE_PASS}"
  echo "  ANDROID_KEY_PASSWORD     = ${KEYSTORE_PASS}"
  echo "  ANDROID_KEYSTORE_BASE64  = ${KEYSTORE_B64}"
fi

echo ""
echo "====================================================================="
echo "THÔNG TIN ĐĂNG KÝ ANDROID TRÊN FIREBASE CONSOLE (CHỈ LÀM 1 LẦN)"
echo "====================================================================="
echo "1. Mở link: https://console.firebase.google.com/project/polished-zoo-l5gvv/settings/general"
echo "2. Chọn 'Add app' -> Android:"
echo "   - Android package name : com.moc.countdown"
echo "   - SHA-1                : ${SHA1}"
echo "   - SHA-256 (tùy chọn)   : ${SHA256}"
echo "3. Tải file 'google-services.json' và tải lên thư mục gốc của repo GitHub"
echo "   (hoặc lưu nội dung vào GitHub Secret: GOOGLE_SERVICES_JSON_BASE64)."
if [ "${UPLOADED_TO_GH}" = "true" ]; then
  echo "4. Chạy lại workflow 'Build & Publish Android APK' trên GitHub Actions."
fi
echo "====================================================================="
