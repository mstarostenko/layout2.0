/**
 * Utility functions for working with diffs
 * Most diff operations have been moved to feature-specific action files
 */

/**
 * Strip __typename from GraphQL responses
 * This is needed when sending data back to the server
 */
export function stripTypename<T>(obj: T): T {
	if (obj === null || obj === undefined) {
		return obj
	}

	if (Array.isArray(obj)) {
		return obj.map((item) => stripTypename(item)) as unknown as T
	}

	if (typeof obj === "object") {
		const newObj: Record<string, unknown> = {}
		for (const [key, value] of Object.entries(obj)) {
			if (key !== "__typename") {
				newObj[key] = stripTypename(value)
			}
		}
		return newObj as T
	}

	return obj
}
