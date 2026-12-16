import { HairlineLiveIcon, type LiveIconProps } from './icon-live';

const body = '<mask id="__ID__0" maskUnits="userSpaceOnUse" x="0" y="0" width="20" height="20" stroke="none"><rect width="20" height="20" fill="#fff"/><path d="M3.33 3.33 L16.66 16.66" stroke="#000" stroke-width="5.25" stroke-linecap="round" stroke-linejoin="round" fill="none" class="lv-draw" pathLength="1"/></mask><g mask="url(#__ID__0)"><path d="M2.41 10.92 C2 10.35 2 9.64 2.41 9.07 C4.46 6.10 7.12 4.35 10 4.35 C12.87 4.35 15.53 6.10 17.59 9.07 C18 9.64 18 10.35 17.59 10.92 C15.53 13.89 12.87 15.64 10 15.64 C7.12 15.64 4.46 13.89 2.41 10.92 Z"/><g class="lv-pupil"><circle cx="10" cy="10" r="3.07"/></g></g><path d="M3.33 3.33 L16.66 16.66" class="lv-draw" pathLength="1"/>';

/** Eye, live. Shown → Hidden. Pass active to play the change. */
export function LiveEyeIcon(props: LiveIconProps) {
  return <HairlineLiveIcon {...props} body={body} />;
}
