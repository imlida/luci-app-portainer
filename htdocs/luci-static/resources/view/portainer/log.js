'use strict';
'require poll';
'require rpc';
'require ui';
'require view';

const callLog = rpc.declare({
	object: 'luci.portainer',
	method: 'log',
	expect: { '': {} }
});

const callAction = rpc.declare({
	object: 'luci.portainer',
	method: 'action',
	params: [ 'name' ],
	expect: { '': {} }
});

function logArea() {
	return E('textarea', {
		'class': 'cbi-input-textarea',
		'style': 'width:100%;font-family:monospace;font-size:12px;white-space:pre',
		'rows': 20,
		'readonly': 'readonly',
		'wrap': 'off',
		'spellcheck': 'false'
	});
}

/* replace the text, staying at the bottom if the user has not scrolled up */
function setLog(textarea, text, force) {
	const atBottom = force || textarea.scrollTop + textarea.clientHeight >= textarea.scrollHeight - 10;

	text = text || '';
	if (textarea.value !== text)
		textarea.value = text;

	if (atBottom)
		textarea.scrollTop = textarea.scrollHeight;
}

return view.extend({
	load: function() {
		return L.resolveDefault(callLog(), {});
	},

	update: function(data, force) {
		let text = data.container;

		if (text == null)
			text = (data.docker_running === false) ? _('The Docker daemon is not running.') : _('The container does not exist.');

		setLog(this.taskLog, data.task, force);
		setLog(this.containerLog, text, force);
	},

	handleClear: function() {
		return callAction('clear_log').then(L.bind(function() {
			return L.resolveDefault(callLog(), {}).then(L.bind(this.update, this));
		}, this));
	},

	render: function(data) {
		this.taskLog = logArea();
		this.containerLog = logArea();

		poll.add(L.bind(function() {
			return L.resolveDefault(callLog(), {}).then(L.bind(this.update, this));
		}, this), 5);

		/* scroll to the end once the text areas are part of the page */
		window.requestAnimationFrame(L.bind(this.update, this, data, true));

		return E([], [
			E('h2', { 'name': 'content' }, [ _('Portainer Log') ]),
			E('div', { 'class': 'cbi-map-descr' }, [
				_('The logs refresh every 5 seconds.')
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', [ _('Operation log') ]),
				E('div', { 'class': 'cbi-section-descr' }, [
					_('Messages from creating, updating and controlling the Portainer container.')
				]),
				this.taskLog,
				E('div', { 'class': 'right', 'style': 'margin-top:.5em' }, [
					E('button', {
						'class': 'btn cbi-button cbi-button-reset',
						'click': ui.createHandlerFn(this, 'handleClear')
					}, [ _('Clear operation log') ])
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', [ _('Container log') ]),
				E('div', { 'class': 'cbi-section-descr' }, [
					_('The last 300 lines written by Portainer.')
				]),
				this.containerLog
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
