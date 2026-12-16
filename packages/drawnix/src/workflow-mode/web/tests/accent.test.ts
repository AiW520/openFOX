import { expect, it } from 'vitest';
import { getAntThemeConfig } from '../src/lib/app-theme';
import { accents } from '../../../utils/ui-accent';

function contrast(a: string, b: string) {
    const luminance = (hex: string) => hex.match(/[a-f0-9]{2}/gi)!.slice(0, 3)
        .map(part => parseInt(part, 16) / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    const first = luminance(a), second = luminance(b);
    return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
}

it.each([false, true])('preserves status and surfaces and keeps preset text readable (dark=%s)', dark => {
    const base = getAntThemeConfig(dark);
    for (const preset of Object.values(accents)) {
        const color = dark ? preset.dark : preset.light;
        const custom = getAntThemeConfig(dark, color);
        expect(custom.token?.colorPrimary).toBe(color);
        expect(custom.token?.colorInfo).toBe(base.token?.colorInfo);
        expect(custom.token?.colorBgElevated).toBe(base.token?.colorBgElevated);
        expect(custom.components?.Alert).toEqual(base.components?.Alert);
        expect(contrast(color, custom.token?.colorTextLightSolid as string)).toBeGreaterThanOrEqual(4.5);
    }
    expect(base.token?.colorPrimary).toBe(dark ? '#fafafa' : '#171717');
});
