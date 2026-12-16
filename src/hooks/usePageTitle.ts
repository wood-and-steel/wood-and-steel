import React from 'react';

/** Set the browser tab's title while mounted, restoring the previous one afterwards. */
export function usePageTitle(title: string): void {
  React.useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
