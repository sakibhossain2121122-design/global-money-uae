import argparse
from pathlib import Path
import re
import shutil


def main():
    parser = argparse.ArgumentParser(description='Add EPS Sandbox checkout to GLOBAL MONEY UAE V14.')
    parser.add_argument('android_root', type=Path)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()

    app = args.android_root / 'app'
    source = app / 'src/main/java/com/globalmoney/uae/demo'
    activity = source / 'MainActivity.kt'
    api = source / 'AccountApi.kt'
    component = source / 'EpsSandboxTopUp.kt'
    gradle = app / 'build.gradle.kts'
    activity_text = activity.read_text(encoding='utf-8')
    api_text = api.read_text(encoding='utf-8')
    gradle_text = gradle.read_text(encoding='utf-8')
    component_text = Path(__file__).with_name(component.name).read_text(encoding='utf-8')

    call = 'EpsSandboxTopUp(api, bn) { loadHome() }'
    if activity_text.count(call) == 1 and component.exists() and (
        component.read_text(encoding='utf-8') == component_text
        and re.search(r'(?m)^\s*versionCode\s*=\s*67\s*$', gradle_text)
    ):
        print('EPS Android source is already updated to versionCode 67.')
        return

    anchor = r'(?m)^([ \t]*)TutorialVideoCard\(api,"add_money",[^\r\n]+\)[ \t]*$'
    anchors = list(re.finditer(anchor, activity_text))
    if len(anchors) != 1 or call in activity_text or component.exists() or 'fun loadHome()' not in activity_text:
        raise SystemExit('The V14 Add Money source did not match exactly. Source files were left as-is.')
    if not re.search(r'fun\s+request\s*\(', api_text):
        raise SystemExit('AccountApi.kt did not contain the expected request method.')
    updated_gradle, matches = re.subn(r'(?m)^(\s*versionCode\s*=\s*)66(\s*)$', r'\g<1>67\2', gradle_text)
    if matches != 1 or 'com.globalmoney.uae.premium' not in gradle_text:
        raise SystemExit('Use the GLOBAL MONEY UAE V14 source with versionCode 66.')
    match = anchors[0]
    updated_activity = activity_text[:match.end()] + '\n' + match[1] + call + activity_text[match.end():]
    if args.check:
        print('V14 Add Money source matches. Ready to apply EPS sandbox checkout.')
        return

    backups = {path: path.with_name(path.name + '.before-eps67') for path in (activity, gradle)}
    if any(path.exists() for path in backups.values()):
        raise SystemExit('Existing EPS backup files found. Review the source before applying again.')
    for path, backup in backups.items():
        shutil.copy2(path, backup)
    written = []
    try:
        for path, content in ((component, component_text), (activity, updated_activity), (gradle, updated_gradle)):
            written.append(path)
            path.write_text(content, encoding='utf-8')
    except OSError:
        for path in reversed(written):
            if path in backups:
                shutil.copy2(backups[path], path)
            else:
                path.unlink(missing_ok=True)
        raise
    print('EPS sandbox Add Money inserted. versionCode 67. Source backups are next to the original files.')


if __name__ == '__main__':
    main()
