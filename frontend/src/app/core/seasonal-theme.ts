export type SeasonalTheme = 'snow' | 'christmas' | 'newyear';

/** The theme chosen by the date script in index.html, or undefined outside the season. */
export function seasonalTheme(): SeasonalTheme | undefined {
  return document.documentElement.dataset['theme'] as SeasonalTheme | undefined;
}
