import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/** Pull to refresh for a page without one main query: loads again everything the page shows. */
export function usePullRefresh() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void client.refetchQueries({ type: 'active' }).finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
