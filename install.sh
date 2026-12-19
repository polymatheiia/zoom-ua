#!/usr/bin/env bash
# Installs the Ukrainian translation for Zoom (Linux).
# Run from the directory containing ru.qm:
#   bash install.sh

set -euo pipefail

case "$OSTYPE" in
    linux*)
        if [[ ! -f "ru.qm" ]]; then
            echo "Error: ru.qm not found. Run this script from the repository root."
            exit 1
        fi
        # Native package, then Flatpak (system, then per-user). Flatpak's
        # `active` symlink points at the current commit-hash deployment.
        # Install into every copy found (native and Flatpak can coexist).
        FOUND=()
        for cand in \
            /opt/zoom/translations/ru.qm \
            /var/lib/flatpak/app/us.zoom.Zoom/x86_64/stable/active/files/extra/zoom/translations/ru.qm \
            "$HOME"/.local/share/flatpak/app/us.zoom.Zoom/x86_64/stable/active/files/extra/zoom/translations/ru.qm; do
            [[ -f "$cand" ]] && FOUND+=("$cand")
        done
        if [[ ${#FOUND[@]} -eq 0 ]]; then
            echo "Error: Could not find ru.qm (checked /opt/zoom and Flatpak us.zoom.Zoom)."
            exit 1
        fi
        for DEST in "${FOUND[@]}"; do
            if [[ -w "$DEST" ]]; then
                echo "Installing to $DEST..."
                cp ru.qm "$DEST"
            else
                echo "Installing to $DEST (sudo required)..."
                sudo cp ru.qm "$DEST"
            fi
        done
        echo "Done. Restart Zoom, then right-click its tray icon → Switch Languages → Русский"
        ;;
    darwin*)
        echo "macOS is not supported."
        echo "The macOS Zoom client does not use .qm translation files — its interface"
        echo "strings are stored as native .lproj resources inside the code-signed app"
        echo "bundle, which cannot be safely replaced. See the README for details."
        exit 1
        ;;
    *)
        echo "Unsupported OS: $OSTYPE. Use zoom-ua-installer.exe on Windows."
        exit 1
        ;;
esac
