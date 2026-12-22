const domain = require('../../utils/domain');

Component({
  properties: {
    status: {
      type: String,
      value: 'PENDING'
    },
    size: {
      type: String,
      value: 'normal'
    }
  },

  data: {
    label: '待接单',
    tone: 'pending'
  },

  observers: {
    status: function (status) {
      this.applyStatus(status);
    }
  },

  lifetimes: {
    attached: function () {
      this.applyStatus(this.data.status);
    }
  },

  methods: {
    applyStatus: function (status) {
      const meta = domain.statusMeta(status);
      if (meta.label === this.data.label && meta.tone === this.data.tone) return;
      this.setData({
        label: meta.label,
        tone: meta.tone
      });
    }
  }
});
