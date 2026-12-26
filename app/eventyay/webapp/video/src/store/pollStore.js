export function createPollStore(apiClient) {
	const pendingVotes = new Set()

	return {
		namespaced: true,
		state: {
			polls: null
		},
		getters: {
			pinnedPoll(state) {
				return state.polls?.find(q => q.is_pinned)
			}
		},
		actions: {
			async changeRoom({state}, room) {
				state.polls = null
				if (!room) return
				if (room.modules.some(module => module.type === 'poll')) {
					state.polls = await apiClient.call('poll.list', {room: room.id})
				}
			},
			createPoll({rootState}, {content, options}) {
				// enumerate poll options order attributes
				options.forEach((option, index) => option.order = index + 1)
				return apiClient.call('poll.create', {room: rootState.activeRoom.id, content, options})
			},
			updatePoll({rootState}, {poll, update}) {
				return apiClient.call('poll.update', {room: rootState.activeRoom.id, id: poll.id, ...update})
			},
			async vote({ rootState, dispatch }, { poll, option }) {
				if (pendingVotes.has(poll.id)) return
				const roomId = rootState.activeRoom.id
				pendingVotes.add(poll.id)
				try {
					const run = async () => {
						await apiClient.call('poll.vote', { room: roomId, id: poll.id, options: [option.id] })
						poll.answers = [option.id]
					}
					const sent = await dispatch('offlineInput/attempt', run, { root: true })
					if (!sent) return
				} finally {
					pendingVotes.delete(poll.id)
				}
			},
			openPoll({rootState}, poll) {
				return apiClient.call('poll.update', {room: rootState.activeRoom.id, id: poll.id, state: 'open'})
			},
			closePoll({rootState}, poll) {
				return apiClient.call('poll.update', {room: rootState.activeRoom.id, id: poll.id, state: 'closed'})
			},
			redraftPoll({rootState}, poll) {
				return apiClient.call('poll.update', {room: rootState.activeRoom.id, id: poll.id, state: 'draft'})
			},
			archivePoll({rootState}, poll) {
				return apiClient.call('poll.update', {room: rootState.activeRoom.id, id: poll.id, state: 'archived', is_pinned: false})
			},
			unarchivePoll({rootState}, poll) {
				return apiClient.call('poll.update', {room: rootState.activeRoom.id, id: poll.id, state: 'open'})
			},
			async archiveAll({state, rootState}) {
				if (!state.polls?.length) return
				const roomId = rootState.activeRoom.id
				const results = await Promise.allSettled(
					state.polls.map(poll =>
						apiClient.call('poll.update', {room: roomId, id: poll.id, state: 'archived', is_pinned: false})
					)
				)
				const rejected = results.find(result => result.status === 'rejected')
				if (rejected) throw rejected.reason
			},
			deletePoll({rootState}, poll) {
				return apiClient.call('poll.delete', {room: rootState.activeRoom.id, id: poll.id})
			},
			pinPoll({rootState}, poll) {
				return apiClient.call('poll.pin', {room: rootState.activeRoom.id, id: poll.id})
			},
			// redirect per poll menu unpin to global unpin
			unpinPoll({dispatch}) {
				return dispatch('unpinAllPolls')
			},
			unpinAllPolls({rootState}) {
				return apiClient.call('poll.unpin', {room: rootState.activeRoom.id})
			},
			'api::poll.created_or_updated'({state}, {poll}) {
				const existingPoll = state.polls.find(q => q.id === poll.id)
				if (existingPoll) {
					for (const [key, value] of Object.entries(poll)) {
						existingPoll[key] = value
					}
				} else {
					state.polls.push(poll)
				}
			},
			'api::poll.deleted'({state}, {id}) {
				const pollIndex = state.polls.findIndex(q => q.id === id)
				if (pollIndex > -1) {
					state.polls.splice(pollIndex, 1)
				}
			},
			'api::poll.pinned'({state}, {id}) {
				for (const poll of state.polls) {
					// unpin all other polls
					poll.is_pinned = poll.id === id
				}
			},
			'api::poll.unpinned'({state}) {
				// TODO check room
				for (const poll of state.polls) {
					// unpin all polls
					poll.is_pinned = false
				}
			}
		}
	}
}
