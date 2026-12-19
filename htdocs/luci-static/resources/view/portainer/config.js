'use strict';
'require dom';
'require form';
'require poll';
'require rpc';
'require ui';
'require view';

const callStatus = rpc.declare({
	object: 'luci.portainer',
	method: 'status',
	expect: { '': {} }
});

const callAction = rpc.declare({
	object: 'luci.portainer',
	method: 'action',
	params: [ 'name' ],
	expect: { '': {} }
});

/* Portainer refuses to create the first administrator 5 minutes after start */
const INIT_TIMEOUT = 300;

const reName = /^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/;
const reImage = /^\S+$/;
const reSocket = /^\/[^:]*$/;
const reHostPath = /^\/[^:,]*$/;

function getStatus() {
	return callStatus().catch(function(err) {
		return { rpc_error: (err && err.message) ? err.message : String(err) };
	});
}

function label(color, text) {
	return E('span', { 'style': 'font-weight:bold;color:' + color }, [ text ]);
}

function webUrl(proto, port) {
	return proto + '://' + window.location.hostname + ':' + port + '/';
}

function errorMessage(res) {
	switch (res.error) {
	case 'busy':
		return _('Another operation is in progress, please try again later.');
	case 'docker_not_running':
		return _('The Docker daemon is not running.');
	case 'no_container':
		return _('The Portainer container does not exist.');
	case 'unmanaged':
		return _('The container was not created by this application and is left untouched.');
	case 'failed':
		return res.message ? _('Operation failed: %s').format(res.message) : _('Operation failed.');
	default:
		return _('Invalid request.');
	}
}

function portValidator(others) {
	return function(section_id, value) {
		if (value == null || value === '')
			return true;

		for (let i = 0; i < others.length; i++) {
			if (this.section.formvalue(section_id, others[i]) === value)
				return _('This port is already used by another setting.');
		}

		return true;
	};
}

return view.extend({
	load: function() {
		return getStatus();
	},

	taskText: function(task) {
		if (task.phase === 'wait')
			return _('Waiting for the Docker daemon…');

		if (task.phase === 'pull') {
			if (task.layers_total > 0)
				return _('Pulling the image… (%d/%d layers)').format(task.layers_done, task.layers_total);

			return _('Pulling the image…');
		}

		switch (task.action) {
		case 'upgrade':
			return _('Updating Portainer…');
		case 'recreate':
			return _('Recreating the container…');
		default:
			return _('Applying settings…');
		}
	},

	runAction: function(name) {
		return callAction(name).then(L.bind(function(res) {
			if (res && res.error)
				ui.addNotification(null, E('p', [ errorMessage(res) ]), 'danger');

			return this.refresh();
		}, this)).catch(function(err) {
			ui.addNotification(null, E('p', [ _('Request failed: %s').format(err.message || err) ]), 'danger');
		});
	},

	handleAction: function(name, confirmTitle, confirmText) {
		if (!confirmText)
			return this.runAction(name);

		return new Promise(L.bind(function(resolve) {
			ui.showModal(confirmTitle, [
				E('p', [ confirmText ]),
				E('div', { 'class': 'right' }, [
					E('button', {
						'class': 'btn',
						'click': function() {
							ui.hideModal();
							resolve();
						}
					}, [ _('Cancel') ]),
					' ',
					E('button', {
						'class': 'btn cbi-button-action important',
						'click': L.bind(function() {
							ui.hideModal();
							resolve(this.runAction(name));
						}, this)
					}, [ _('Continue') ])
				])
			]);
		}, this));
	},

	actionButton: function(cls, text, name, confirmTitle, confirmText) {
		return E('button', {
			'class': 'btn cbi-button ' + cls,
			'click': ui.createHandlerFn(this, 'handleAction', name, confirmTitle, confirmText)
		}, [ text ]);
	},

	renderStatus: function(st) {
		const c = st.container;
		const task = st.task;
		const managed = !!(c && c.managed);
		const running = !!(managed && c.running && c.status === 'running');
		const logUrl = L.url('admin/services/portainer/log');
		const rows = [];
		const notes = [];
		const buttons = [];
		let state;

		if (st.rpc_error) {
			return [ E('div', { 'class': 'alert-message warning' }, [
				_('Unable to query the status: %s').format(st.rpc_error)
			]) ];
		}

		/* Docker */
		if (!st.docker_installed) {
			state = label('red', _('Not installed'));
			notes.push(E('div', { 'class': 'alert-message error' }, [
				_('Docker is not installed. Install the "docker" and "dockerd" packages first.')
			]));
		}
		else if (!st.docker_running) {
			state = label('red', _('Not running'));
			notes.push(E('div', { 'class': 'alert-message warning' }, [
				_('The Docker daemon is not running, so Portainer cannot run either.')
			]));
			if (st.dockerd_service)
				buttons.push(this.actionButton('cbi-button-apply', _('Start Docker'), 'start_docker'));
		}
		else {
			state = [ label('green', _('Running')), ' ', _('(version %s)').format(st.docker_version) ];
		}
		rows.push([ _('Docker'), state ]);

		/* Portainer */
		if (!st.docker_running) {
			state = st.enabled ? label('red', _('Not running')) : label('gray', _('Disabled'));
		}
		else if (!c) {
			state = st.enabled ? label('orange', _('Not created')) : label('gray', _('Disabled'));
		}
		else if (!managed) {
			state = label('red', _('Name conflict'));
		}
		else if (c.status === 'restarting') {
			state = label('orange', _('Restarting'));
		}
		else if (c.status === 'paused') {
			state = label('orange', _('Paused'));
		}
		else if (c.running) {
			state = [ label('green', _('Running')) ];
			if (c.version)
				state.push(' ', _('(version %s)').format(c.version));
			if (c.uptime != null)
				state.push(E('br'), E('small', [ _('Up %s').format('%t'.format(c.uptime)) ]));
		}
		else {
			state = label('red', c.status === 'created' ? _('Not started') : _('Stopped'));
		}
		rows.push([ _('Portainer'), state ]);
		rows.push([ _('Image'), (c && c.image) ? c.image : st.image ]);

		if (running && (c.http_port || c.https_port)) {
			const links = [];

			if (c.http_port)
				links.push(E('a', { 'href': webUrl('http', c.http_port), 'target': '_blank', 'rel': 'noopener noreferrer' },
					[ webUrl('http', c.http_port) ]));
			if (c.https_port)
				links.push(E('a', { 'href': webUrl('https', c.https_port), 'target': '_blank', 'rel': 'noopener noreferrer' },
					[ webUrl('https', c.https_port) ]));

			rows.push([ _('Web interface'), links.reduce(function(acc, link) {
				if (acc.length)
					acc.push(E('br'));
				acc.push(link);
				return acc;
			}, []) ]);

			buttons.unshift(E('a', {
				'class': 'btn cbi-button cbi-button-apply',
				'href': c.http_port ? webUrl('http', c.http_port) : webUrl('https', c.https_port),
				'target': '_blank',
				'rel': 'noopener noreferrer'
			}, [ _('Open web interface') ]));
		}

		/* notes */
		if (task) {
			notes.push(E('div', { 'class': 'alert-message notice' }, [
				E('em', { 'class': 'spinning' }, [ this.taskText(task) ]),
				task.message ? E('div', [ E('small', [ task.message ]) ]) : ''
			]));
		}

		if (c && !managed) {
			notes.push(E('div', { 'class': 'alert-message error' }, [
				_('A container named "%s" already exists, but it was not created here. Remove that container or choose another container name in the advanced settings.').format(st.name)
			]));
		}
		else if (running && c.init === 'pending') {
			let text = _('Portainer is waiting for the administrator account. Open the web interface and create it within 5 minutes after the start, otherwise Portainer locks itself for security reasons.');

			if (c.uptime != null && c.uptime < INIT_TIMEOUT)
				text += ' ' + _('Time left: %s.').format('%t'.format(INIT_TIMEOUT - c.uptime));

			notes.push(E('div', { 'class': 'alert-message warning' }, [ text ]));
		}
		else if (running && c.init === 'timeout') {
			notes.push(E('div', { 'class': 'alert-message error' }, [
				_('Portainer has locked itself because no administrator account was created within 5 minutes after the start. Restart it and create the account in time, or set an initial administrator password below.')
			]));
		}
		else if (managed && c.status === 'restarting') {
			notes.push(E('div', { 'class': 'alert-message error' },
				_('Portainer keeps exiting and is being restarted by Docker. Check the <a href="%s">container log</a> for the cause.').format(logUrl)));
		}
		else if (managed && !c.running && c.error) {
			notes.push(E('div', { 'class': 'alert-message error' }, [
				_('Docker reported: %s').format(c.error)
			]));
		}

		/* static translated text with markup is passed as a string (innerHTML),
		 * everything that comes from the device is passed as a text node */
		if (managed && c.outdated && !task) {
			notes.push(E('div', { 'class': 'alert-message warning' },
				_('The container does not match the saved settings. Check the <a href="%s">log</a> for errors, or recreate the container.').format(logUrl)));
		}
		else if (!c && st.enabled && st.docker_running && !task) {
			notes.push(E('div', { 'class': 'alert-message warning' },
				_('The container has not been created yet. Check the <a href="%s">log</a> for errors, or create it now.').format(logUrl)));
		}

		/* actions */
		if (st.docker_running && !task) {
			if (managed && c.running) {
				buttons.push(this.actionButton('cbi-button-action', _('Restart'), 'restart'));
				buttons.push(this.actionButton('cbi-button-reset', _('Stop'), 'stop'));
			}
			else if (managed) {
				buttons.push(this.actionButton('cbi-button-apply', _('Start'), 'start'));
			}
			else if (!c && st.enabled) {
				buttons.push(this.actionButton('cbi-button-apply', _('Create container'), 'apply'));
			}

			if (managed || st.enabled) {
				buttons.push(this.actionButton('cbi-button-action', _('Update image'), 'upgrade',
					_('Update image'),
					_('Download the latest version of "%s" and recreate the container if a newer version is found? Portainer is unavailable for a moment, its data is kept.').format(st.image)));
			}

			if (managed && st.enabled) {
				buttons.push(this.actionButton('cbi-button-negative', _('Recreate container'), 'recreate',
					_('Recreate container'),
					_('Remove the Portainer container and create it again from the current settings? Portainer data is kept.')));
			}
		}

		return [
			E('table', { 'class': 'table' }, rows.map(function(row) {
				return E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'width': '33%' }, [ row[0] ]),
					E('td', { 'class': 'td left' }, Array.isArray(row[1]) ? row[1] : [ row[1] ])
				]);
			})),
			E('div', {}, notes),
			E('div', { 'style': 'margin:1em 0 1.5em' }, buttons.reduce(function(acc, btn) {
				if (acc.length)
					acc.push(' ');
				acc.push(btn);
				return acc;
			}, []))
		];
	},

	refresh: function() {
		return getStatus().then(L.bind(function(st) {
			this.status = st;
			if (this.statusNode)
				dom.content(this.statusNode, this.renderStatus(st));
		}, this));
	},

	render: function(status) {
		let m, s, o;

		this.status = status;

		m = new form.Map('portainer', _('Portainer'),
			_('Portainer is a web interface for managing Docker containers, images, volumes and networks. This page runs Portainer CE as a container on this device and keeps it in line with the settings below.'));

		/* rendered again whenever the map is saved */
		s = m.section(form.NamedSection, '_status');
		s.render = L.bind(function() {
			this.statusNode = E('div', {}, this.renderStatus(this.status));

			return E('div', { 'class': 'cbi-section' }, [
				E('h3', [ _('Status') ]),
				this.statusNode
			]);
		}, this);

		s = m.section(form.NamedSection, 'main', 'portainer', _('Settings'));
		s.addremove = false;
		s.tab('general', _('General Settings'));
		s.tab('advanced', _('Advanced Settings'));

		o = s.taboption('general', form.Flag, 'enabled', _('Enable'),
			_('Run Portainer and start it again after a reboot. The image is downloaded on first use, which can take a few minutes.'));
		o.rmempty = false;

		o = s.taboption('general', form.Value, 'image', _('Image'),
			_('Docker image to run. If Docker Hub cannot be reached, configure a registry mirror for dockerd or enter an image from a mirror registry.'));
		o.value('portainer/portainer-ce:lts', 'portainer/portainer-ce:lts (' + _('Community Edition, long-term support') + ')');
		o.value('portainer/portainer-ce:sts', 'portainer/portainer-ce:sts (' + _('Community Edition, short-term support') + ')');
		o.value('portainer/portainer-ce:latest', 'portainer/portainer-ce:latest');
		o.value('portainer/portainer-ee:lts', 'portainer/portainer-ee:lts (' + _('Business Edition, license key required') + ')');
		o.default = 'portainer/portainer-ce:lts';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return reImage.test(value || '') ? true : _('Please enter a valid image name.');
		};

		o = s.taboption('general', form.Value, 'http_port', _('HTTP port'),
			_('Port on this device for the web interface over HTTP (container port 9000). Leave empty to disable.'));
		o.datatype = 'port';
		o.placeholder = '9000';
		o.validate = function(section_id, value) {
			if ((value == null || value === '') && !this.section.formvalue(section_id, 'https_port'))
				return _('Either the HTTP or the HTTPS port must be set.');

			return portValidator([ 'https_port', 'edge_port' ]).call(this, section_id, value);
		};

		o = s.taboption('general', form.Value, 'https_port', _('HTTPS port'),
			_('Port on this device for the web interface over HTTPS with a self-signed certificate (container port 9443). Leave empty to disable.'));
		o.datatype = 'port';
		o.placeholder = '9443';
		o.validate = function(section_id, value) {
			if ((value == null || value === '') && !this.section.formvalue(section_id, 'http_port'))
				return _('Either the HTTP or the HTTPS port must be set.');

			return portValidator([ 'http_port', 'edge_port' ]).call(this, section_id, value);
		};

		o = s.taboption('general', form.Value, 'edge_port', _('Edge agent port'),
			_('Port of the tunnel server for Portainer Edge agents (container port 8000). Only needed to manage remote Edge environments, leave empty to disable.'));
		o.datatype = 'port';
		o.placeholder = '8000';
		o.validate = portValidator([ 'http_port', 'https_port' ]);

		o = s.taboption('general', form.Value, 'data', _('Data storage'),
			_('Where Portainer keeps its database: the name of a Docker volume, or the absolute path of a directory on this device. Existing data is not moved when this is changed.'));
		o.value('portainer_data', 'portainer_data (' + _('Docker volume') + ')');
		o.value('/opt/portainer', '/opt/portainer (' + _('directory on this device') + ')');
		o.default = 'portainer_data';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			value = value || '';

			if (value.charAt(0) === '/')
				return reHostPath.test(value) ? true : _('The path must not contain ":" or ",".');

			return reName.test(value) ? true : _('Please enter a volume name (letters, digits, "_", "." and "-") or an absolute path.');
		};

		o = s.taboption('general', form.Value, 'admin_password', _('Initial administrator password'),
			_('Optional. When Portainer starts for the first time, the administrator account "admin" is created with this password, so the web interface can be used right away. Ignored once an administrator exists; change the password in Portainer afterwards.'));
		o.password = true;
		o.validate = function(section_id, value) {
			if (value && value.length < 12)
				return _('The password must be at least 12 characters long.');

			return true;
		};

		o = s.taboption('advanced', form.Value, 'container_name', _('Container name'),
			_('Name of the Docker container. A container with this name that was not created here is never modified.'));
		o.default = 'portainer';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return reName.test(value || '') ? true : _('Please enter at least 2 characters: letters, digits, "_", "." and "-".');
		};

		o = s.taboption('advanced', form.Value, 'docker_sock', _('Docker socket'),
			_('Path of the Docker daemon socket. It is mounted into the container so that Portainer can manage this Docker host.'));
		o.default = '/var/run/docker.sock';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return reSocket.test(value || '') ? true : _('Please enter an absolute path.');
		};

		o = s.taboption('advanced', form.DynamicList, 'extra_arg', _('Extra arguments'),
			_('Additional command line arguments for Portainer, one per entry, for example "--log-level=DEBUG".'));

		poll.add(L.bind(this.refresh, this), 5);

		return m.render();
	}
});
