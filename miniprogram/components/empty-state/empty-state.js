Component({
  properties: {
    emoji: {
      type: String,
      value: '🛵'
    },
    title: {
      type: String,
      value: '这里空空的'
    },
    desc: {
      type: String,
      value: ''
    },
    actionText: {
      type: String,
      value: ''
    }
  },

  methods: {
    onAction: function () {
      if (!this.data.actionText) return;
      this.triggerEvent('action');
    }
  }
});
