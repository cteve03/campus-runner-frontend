Component({
  properties: {
    order: {
      type: Object,
      value: {}
    },
    showActions: {
      type: Boolean,
      value: true
    }
  },

  methods: {
    onOpen: function () {
      if (!this.data.order || !this.data.order.id) return;
      this.triggerEvent('open', { id: this.data.order.id });
    },

    onAction: function (event) {
      const key = event.currentTarget.dataset.key;
      if (!key || !this.data.order) return;
      this.triggerEvent('action', {
        key: key,
        id: this.data.order.id
      });
    }
  }
});
