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
        if [[ ! -d /opt/zoom/translations ]]; then
            echo "Error: /opt/zoom/translations not found. Is Zoom installed?"
            echo "Note: Flatpak and Snap installations are not supported by this script."
            exit 1
        fi
        DEST="/opt/zoom/translations/ru.qm"
        echo "Installing to $DEST (sudo required)..."
        sudo cp ru.qm "$DEST"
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
