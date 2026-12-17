import { Redirect } from 'expo-router';

/** `/` lands on the default tab. */
export default function Index() {
  return <Redirect href="/trips" />;
}
