import type { MetaFunction } from "react-router"
import type { Route } from "./+types/_index"

export const meta: MetaFunction = () => {
	return [{ title: "New Remix App" }, { name: "description", content: "Welcome to Remix!" }]
}

export const loader = ({ _request }: Route.LoaderArgs) => {}

export default function Index({ _loaderData }: Route.ComponentProps) {
	return <div className="bg-amber-100">TEST</div>
}
