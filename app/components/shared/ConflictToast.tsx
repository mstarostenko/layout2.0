/**
 * ConflictToast - Notification toast for version conflicts
 *
 * Shared component used by all demo approaches (Board + TodoList)
 * Shows when server rejects operation due to version mismatch
 */

export interface ConflictToastProps {
	show: boolean
	message: string
	onDismiss: () => void
}

export function ConflictToast({ show, message, onDismiss }: ConflictToastProps) {
	if (!show) {
		return null
	}

	return (
		<div className="fixed top-4 right-4 z-50 max-w-md animate-slide-in rounded-lg bg-red-500 px-6 py-4 text-white shadow-lg">
			<div className="flex items-start gap-3">
				{/* Warning icon */}
				<svg className="h-6 w-6 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<title>Warning</title>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
					/>
				</svg>

				{/* Content */}
				<div className="flex-1">
					<div className="mb-1 font-semibold">Conflict Detected</div>
					<div className="text-sm">{message}</div>
				</div>

				{/* Close button */}
				<button
					type="button"
					onClick={onDismiss}
					className="text-white hover:text-gray-200"
					aria-label="Dismiss notification"
				>
					<svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
						<title>Close</title>
						<path
							fillRule="evenodd"
							d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
							clipRule="evenodd"
						/>
					</svg>
				</button>
			</div>
		</div>
	)
}
