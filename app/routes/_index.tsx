import type { MetaFunction } from "react-router"

export const meta: MetaFunction = () => {
	return [{ title: "New Remix App" }, { name: "description", content: "Welcome to Remix!" }]
}

export const loader = () => {}

export default function Index() {
	return <div className="bg-amber-100">TEST</div>
}
